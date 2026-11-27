// Lot A — création de partie, invitation, salle d'attente, lancement ; administration des parties et scénarios.
import { REGLAGES, LIMITES, GENRES } from "../../site/commun/contrat.js";
import { ErreurApi } from "./http.js";
import { valider } from "./scenario/schema.js";
import { envoyerEmail, emailLancement, masquer } from "./email.js";
import { consommer } from "./comptes.js";
import schemaScenario from "../../schema/scenario.schema.json" with { type: "json" };

/** Alphabet des codes de partie : sans 0/O/1/I (32 signes, tirage sans biais). */
export const ALPHABET_CODE = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const VISIBILITES = ["prive", "hotes", "public"];
/** Plafond par IP des consultations d'invitation et des inscriptions (contre l'énumération des codes de partie). */
export const PLAFOND_INVITATIONS = { prefixe: "invitation", max: 30, fenetreMs: 10 * 60_000 };

async function limiterInvitations(env, request) {
  if (!(await consommer(env, request, PLAFOND_INVITATIONS))) throw new ErreurApi("trop_de_demandes", "Trop de tentatives : réessayez dans quelques minutes.");
}

/** Identité dans l'histoire, contrôlée et nettoyée : `{ prenom, nom, genre }` ; 400 sinon. */
export function lireIdentite(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new ErreurApi("requete_invalide", "Identité : { prenom, nom, genre } attendu");
  const net = (t) => (typeof t === "string" ? t.normalize("NFC").replace(/\s+/g, " ").trim() : "");
  const prenom = net(v.prenom), nom = net(v.nom ?? "");
  if (!prenom || prenom.length > LIMITES.prenomMax) throw new ErreurApi("requete_invalide", `Prénom : 1 à ${LIMITES.prenomMax} caractères`);
  if (nom.length > LIMITES.nomFamilleMax) throw new ErreurApi("requete_invalide", `Nom : au plus ${LIMITES.nomFamilleMax} caractères`);
  if (/[{}<>]/.test(prenom + nom)) throw new ErreurApi("requete_invalide", "Prénom et nom : lettres, espaces, tirets et apostrophes");
  if (!GENRES.includes(v.genre)) throw new ErreurApi("requete_invalide", "Genre : masculin ou féminin");
  return { prenom, nom, genre: v.genre };
}

const memeIdentite = (a, b) => !!a && !!b && `${a.prenom} ${a.nom}`.toLocaleLowerCase("fr") === `${b.prenom} ${b.nom}`.toLocaleLowerCase("fr");

/** 409 si un autre inscrit porte déjà ce prénom et ce nom. */
async function identiteLibre(env, partieId, compteId, identite) {
  const { results } = await env.DB.prepare("SELECT identite FROM participations WHERE partie_id = ?1 AND compte_id != ?2 AND exclu = 0 AND identite IS NOT NULL")
    .bind(partieId, compteId).all();
  if (results.some((r) => memeIdentite(lireJson(r.identite, null), identite))) {
    throw new ErreurApi("conflit", "Un autre joueur porte déjà ce prénom et ce nom : ajoutez un nom de famille ou changez-le.");
  }
}

/** Dernière identité donnée, retenue sur le compte pour pré-remplir la suivante. */
const retenirIdentite = (env, compteId, identite) =>
  env.DB.prepare("UPDATE comptes SET reglages = json_set(CASE WHEN json_valid(reglages) THEN reglages ELSE '{}' END, '$.identite', json(?2)) WHERE id = ?1")
    .bind(compteId, JSON.stringify(identite)).run();

export function codePartie() {
  return [...crypto.getRandomValues(new Uint8Array(4))].map((o) => ALPHABET_CODE[o & 31]).join("");
}

const lireJson = (t, defaut = {}) => { try { return JSON.parse(t); } catch { return defaut; } };
const peutVoirScenario = (compte) => (compte.role === "admin" ? "?1 IS NOT NULL" : "(s.visibilite IN ('public', 'hotes') OR s.proprietaire_id = ?1)");

async function scenarioVisible(env, compte, id) {
  return env.DB.prepare(`SELECT s.id, s.titre, s.fiche, s.contenu FROM scenarios s WHERE s.id = ?2 AND ${peutVoirScenario(compte)}`).bind(compte.id, id).first();
}

/** Réglages d'une nouvelle partie, contrôlés contre la fiche du scénario et REGLAGES (`v1: true`). */
export function reglagesPartie(fiche, corps) {
  const d = REGLAGES.defaut;
  const choix = (cle, liste, permis, filtreV1) => {
    const v = corps[cle] ?? d[cle];
    const ok = liste.find((x) => x.id === v && (!filtreV1 || x.v1)) && permis.includes(v);
    if (!ok) throw new ErreurApi("requete_invalide", `Réglage « ${cle} » non proposé pour ce scénario : ${v}`);
    return v;
  };
  const r = {
    mode: choix("mode", REGLAGES.modes, fiche.modes, true),
    duree: choix("duree", REGLAGES.durees, fiche.durees, true),
    rythme: choix("rythme", REGLAGES.rythmes, REGLAGES.rythmes.map((x) => x.id), false),
    ton: choix("ton", REGLAGES.tons, fiche.tons, false),
    difficulte: choix("difficulte", REGLAGES.difficultes, fiche.difficultes, false),
    heureRecit: corps.heureRecit ?? d.heureRecit,
    fuseau: d.fuseau,
  };
  if (typeof r.heureRecit !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.heureRecit)) throw new ErreurApi("requete_invalide", "Heure du récit au format HH:MM");
  const min = Math.max(fiche.joueurs.min, LIMITES.joueursMin), max = Math.min(fiche.joueurs.max, LIMITES.joueursMax);
  const mj = corps.maxJoueurs ?? max;
  if (!Number.isInteger(mj) || mj < min || mj > max) throw new ErreurApi("requete_invalide", `Nombre maximal de joueurs entre ${min} et ${max}`);
  r.maxJoueurs = mj;
  return r;
}

async function inscrits(env, id) {
  const { results } = await env.DB.prepare(
    `SELECT pa.compte_id, c.pseudo, c.email, pa.alerte_email, pa.identite, (pa.compte_id = p.hote_id) AS hote FROM participations pa
     JOIN comptes c ON c.id = pa.compte_id JOIN parties p ON p.id = pa.partie_id
     WHERE pa.partie_id = ?1 AND pa.exclu = 0 ORDER BY (pa.compte_id = p.hote_id) DESC, pa.rejoint_le, pa.rowid`
  ).bind(id).all();
  return results;
}

const SELECT_PARTIE = `SELECT p.*, h.pseudo AS hote_pseudo,
  (SELECT COUNT(*) FROM participations x WHERE x.partie_id = p.id AND x.exclu = 0) AS nb_inscrits,
  (SELECT json_extract(sc.fiche, '$.identites') FROM scenarios sc WHERE sc.id = p.scenario_id) AS identites
  FROM parties p JOIN comptes h ON h.id = p.hote_id`;

export function resumePartie(l) {
  const reglages = lireJson(l.reglages);
  const r = {
    id: l.id, titre: l.titre, scenario: l.scenario_id, etat: l.etat, reglages,
    hote: { compteId: l.hote_id, pseudo: l.hote_pseudo ?? null }, nbInscrits: l.nb_inscrits,
  };
  const duree = REGLAGES.durees.find((x) => x.id === reglages.duree);
  if (duree) r.nbTours = duree.tours;
  if (l.prochain_tour_le) r.prochainTourLe = l.prochain_tour_le;
  if (l.identites) r.identites = true;
  return r;
}

async function lirePartie(env, id) {
  const l = await env.DB.prepare(`${SELECT_PARTIE} WHERE p.id = ?1`).bind(String(id).toUpperCase()).first();
  if (!l) throw new ErreurApi("introuvable", "Partie introuvable");
  return l;
}

/** La partie, si ce compte en est l'hôte (ou administrateur) ; 403 sinon. */
async function partieDeLHote(env, compte, id) {
  const l = await lirePartie(env, id);
  if (l.hote_id !== compte.id && compte.role !== "admin") throw new ErreurApi("interdit", "Réservé à l'hôte de la partie");
  return l;
}

async function creerPartie({ env, compte, corps }) {
  if (typeof corps.scenario !== "string") corps.scenario = REGLAGES.defaut.scenario;
  const s = await scenarioVisible(env, compte, corps.scenario);
  if (!s) throw new ErreurApi("introuvable", "Scénario introuvable");
  const reglages = reglagesPartie(lireJson(s.fiche), corps);
  const maintenant = Date.now();
  for (let essai = 0; essai < 12; essai++) {
    const id = codePartie();
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO parties (id, hote_id, scenario_id, etat, reglages, titre, cree_le) VALUES (?1, ?2, ?3, 'attente', ?4, ?5, ?6)")
          .bind(id, compte.id, s.id, JSON.stringify(reglages), s.titre, maintenant),
        env.DB.prepare("INSERT INTO participations (partie_id, compte_id, rejoint_le) VALUES (?1, ?2, ?3)").bind(id, compte.id, maintenant),
      ]);
      return { partie: resumePartie(await lirePartie(env, id)) };
    } catch (e) {
      if (!/UNIQUE/i.test(String(e?.message))) throw e;
    }
  }
  throw new ErreurApi("erreur_serveur", "Impossible d'attribuer un code de partie : réessayez.");
}

async function ecrireIdentite(env, l, compteId, identite) {
  if (l.etat !== "attente" || l.lance_le) throw new ErreurApi("partie_lancee", "La partie a déjà commencé : l'identité ne change plus");
  await identiteLibre(env, l.id, compteId, identite);
  const r = await env.DB.prepare(
    `UPDATE participations SET identite = ?3 WHERE partie_id = ?1 AND compte_id = ?2 AND exclu = 0
     AND (SELECT etat = 'attente' AND lance_le IS NULL FROM parties WHERE id = ?1)`
  ).bind(l.id, compteId, JSON.stringify(identite)).run();
  if (!r.meta?.changes) {
    const p = await lirePartie(env, l.id);
    if (p.etat !== "attente" || p.lance_le) throw new ErreurApi("partie_lancee", "La partie a déjà commencé : l'identité ne change plus");
    throw new ErreurApi("interdit", "Vous ne participez pas à cette partie");
  }
  await retenirIdentite(env, compteId, identite);
}

async function changerIdentite({ env, compte, params, corps }) {
  const identite = lireIdentite(corps?.identite);
  await ecrireIdentite(env, await lirePartie(env, params.id), compte.id, identite);
  return { identite };
}

async function rejoindre({ request, env, compte, params, corps }) {
  await limiterInvitations(env, request);
  const l = await lirePartie(env, params.id);
  const deja = await env.DB.prepare("SELECT exclu FROM participations WHERE partie_id = ?1 AND compte_id = ?2").bind(l.id, compte.id).first();
  if (deja?.exclu) throw new ErreurApi("interdit", "L'hôte vous a retiré de cette partie");
  const identite = corps?.identite != null ? lireIdentite(corps.identite) : null;
  if (deja) {
    if (identite) await ecrireIdentite(env, l, compte.id, identite);
    return { partie: resumePartie(l) };
  }
  if (l.etat !== "attente" || l.lance_le) throw new ErreurApi("partie_lancee", "La partie a déjà commencé");
  if (identite) await identiteLibre(env, l.id, compte.id, identite);
  const reglages = lireJson(l.reglages);
  if (l.nb_inscrits >= (reglages.maxJoueurs || LIMITES.joueursMax)) throw new ErreurApi("partie_pleine", "La partie est complète");
  if (compte.pseudo) {
    const pris = await env.DB.prepare(
      `SELECT 1 AS ok FROM participations pa JOIN comptes c ON c.id = pa.compte_id
       WHERE pa.partie_id = ?1 AND pa.exclu = 0 AND c.pseudo = ?2 COLLATE NOCASE`
    ).bind(l.id, compte.pseudo).first();
    if (pris) throw new ErreurApi("conflit", "Ce pseudo est déjà pris dans cette partie : choisissez-en un autre.");
  }
  // Place réservée dans la même requête : deux arrivées simultanées ne dépassent pas le maximum.
  const r = await env.DB.prepare(
    `INSERT INTO participations (partie_id, compte_id, rejoint_le, identite)
     SELECT ?1, ?2, ?3, ?5 WHERE (SELECT etat = 'attente' AND lance_le IS NULL FROM parties WHERE id = ?1)
       AND (SELECT COUNT(*) FROM participations WHERE partie_id = ?1 AND exclu = 0) < ?4`
  ).bind(l.id, compte.id, Date.now(), reglages.maxJoueurs || LIMITES.joueursMax, identite ? JSON.stringify(identite) : null).run();
  if (!r.meta?.changes) {
    const p = await lirePartie(env, l.id);
    if (p.etat !== "attente" || p.lance_le) throw new ErreurApi("partie_lancee", "La partie a déjà commencé");
    throw new ErreurApi("partie_pleine", "La partie est complète");
  }
  if (identite) await retenirIdentite(env, compte.id, identite);
  return { partie: resumePartie(await lirePartie(env, l.id)) };
}

async function exclure({ env, compte, params, corps }) {
  const l = await partieDeLHote(env, compte, params.id);
  if (l.etat !== "attente" || l.lance_le) throw new ErreurApi("partie_lancee", "On n'exclut un joueur qu'avant le lancement");
  if (typeof corps.compteId !== "string") throw new ErreurApi("requete_invalide", "compteId attendu");
  if (corps.compteId === l.hote_id) throw new ErreurApi("requete_invalide", "L'hôte ne s'exclut pas de sa partie");
  const r = await env.DB.prepare(
    `UPDATE participations SET exclu = 1 WHERE partie_id = ?1 AND compte_id = ?2
     AND (SELECT etat = 'attente' AND lance_le IS NULL FROM parties WHERE id = ?1)`
  ).bind(l.id, corps.compteId).run();
  if (!r.meta?.changes) {
    const p = await lirePartie(env, l.id);
    if (p.etat !== "attente" || p.lance_le) throw new ErreurApi("partie_lancee", "On n'exclut un joueur qu'avant le lancement");
    throw new ErreurApi("introuvable", "Ce joueur n'est pas inscrit");
  }
  return undefined;
}

async function lancer({ env, ctx, compte, params, corps }) {
  const l = await partieDeLHote(env, compte, params.id);
  if (l.etat !== "attente" || l.lance_le) throw new ErreurApi("partie_lancee", "La partie est déjà lancée");
  const s = await env.DB.prepare("SELECT fiche, contenu FROM scenarios WHERE id = ?1").bind(l.scenario_id).first();
  if (!s) throw new ErreurApi("introuvable", "Le scénario de cette partie n'existe plus");
  const fiche = lireJson(s.fiche), scenario = lireJson(s.contenu);
  const attribution = corps.attribution ?? {};
  if (!attribution || typeof attribution !== "object" || Array.isArray(attribution)) throw new ErreurApi("requete_invalide", "attribution : objet { compteId: personnageId }");

  const maintenant = Date.now();
  // Verrou : lance_le posé avant tout (rejoindre, exclure et changer de pseudo sont alors refusés), retiré en cas d'échec.
  // La liste des inscrits n'est lue qu'une fois le verrou posé : c'est celle que reçoit le Durable Object.
  const verrou = await env.DB.prepare("UPDATE parties SET lance_le = ?2 WHERE id = ?1 AND etat = 'attente' AND lance_le IS NULL").bind(l.id, maintenant).run();
  if (!verrou.meta?.changes) throw new ErreurApi("partie_lancee", "La partie est déjà lancée");
  const liberer = () => env.DB.prepare("UPDATE parties SET lance_le = NULL WHERE id = ?1 AND etat = 'attente' AND lance_le = ?2").bind(l.id, maintenant).run();
  let liste, prochainTourLe;
  try {
    liste = await inscrits(env, l.id);
    const min = Math.max(fiche.joueurs?.min ?? LIMITES.joueursMin, LIMITES.joueursMin);
    if (liste.length < min) throw new ErreurApi("requete_invalide", `Il faut au moins ${min} joueurs pour lancer`);
    const sansPseudo = liste.filter((i) => !i.pseudo).length;
    if (sansPseudo) throw new ErreurApi("requete_invalide", `${sansPseudo} inscrit${sansPseudo > 1 ? "s n'ont" : " n'a"} pas encore de pseudo`);
    const sansIdentite = fiche.identites ? liste.filter((i) => !i.identite).length : 0;
    if (sansIdentite) throw new ErreurApi("requete_invalide", `${sansIdentite} inscrit${sansIdentite > 1 ? "s n'ont" : " n'a"} pas encore donné son identité dans l'histoire`);
    const jouables = new Set((scenario.personnages || []).filter((p) => p.jouable).map((p) => p.id));
    const ids = new Set(liste.map((i) => i.compte_id)), vus = new Set();
    for (const [cid, pid] of Object.entries(attribution)) {
      if (!ids.has(cid)) throw new ErreurApi("requete_invalide", "attribution : joueur non inscrit");
      if (typeof pid !== "string" || !jouables.has(pid) || vus.has(pid)) throw new ErreurApi("requete_invalide", `attribution : personnage non jouable ou en double (${pid})`);
      vus.add(pid);
    }
    const stub = env.PARTIE.get(env.PARTIE.idFromName(l.id));
    const r = await stub.initialiser({
      partie: { id: l.id, titre: l.titre, scenario: l.scenario_id, hoteId: l.hote_id },
      scenario,
      joueurs: liste.map((i) => ({ compteId: i.compte_id, pseudo: i.pseudo, ...(attribution[i.compte_id] ? { personnage: attribution[i.compte_id] } : {}),
        ...(fiche.identites && i.identite ? { identite: lireJson(i.identite, null) } : {}) })),
      reglages: lireJson(l.reglages),
      maintenant,
    });
    // Erreur métier du Durable Object : renvoyée `{ erreur: { code, message } }`, pas levée à travers le RPC.
    if (r?.erreur) throw new ErreurApi(r.erreur.code, r.erreur.message || "La partie n'a pas pu démarrer");
    prochainTourLe = r?.prochainTourLe;
    const sansEcheance = lireJson(l.reglages).rythme === "hote";
    if (sansEcheance ? prochainTourLe != null : !Number.isFinite(prochainTourLe)) throw new Error(`initialiser sans prochainTourLe : ${JSON.stringify(r)?.slice(0, 200)}`);
  } catch (e) {
    await liberer();
    if (e instanceof ErreurApi) throw e;
    console.error("lancement refusé par la partie", l.id, e?.stack || e);
    throw new ErreurApi("erreur_serveur", "La partie n'a pas pu démarrer : réessayez.");
  }
  const fait = await env.DB.prepare("UPDATE parties SET etat = 'en_cours', prochain_tour_le = ?2 WHERE id = ?1 AND etat = 'attente'")
    .bind(l.id, prochainTourLe).run();
  if (!fait.meta?.changes) throw new ErreurApi("conflit", "La partie a été arrêtée pendant son lancement");

  const envois = Promise.allSettled(liste.filter((i) => i.alerte_email && i.email.includes("@")).map(async (i) => {
    try { await envoyerEmail(env, { a: i.email, ...emailLancement(env, { id: l.id, titre: l.titre, pseudo: i.pseudo }) }); }
    catch (e) { console.error(`e-mail de lancement non envoyé (${l.id}, ${masquer(i.email)}) :`, e?.message || e); }
  }));
  if (ctx?.waitUntil) ctx.waitUntil(envois); else await envois;
  return { partie: resumePartie(await lirePartie(env, l.id)) };
}

async function detail({ env, compte, params }) {
  const l = await lirePartie(env, params.id);
  const liste = await inscrits(env, l.id);
  if (!liste.some((i) => i.compte_id === compte.id) && l.hote_id !== compte.id && compte.role !== "admin") {
    throw new ErreurApi("interdit", "Vous ne participez pas à cette partie");
  }
  return { partie: resumePartie(l), inscrits: liste.map((i) => ({ compteId: i.compte_id, pseudo: i.pseudo ?? null, hote: !!i.hote, identite: i.identite ? lireJson(i.identite, null) : null })) };
}

async function invitation({ request, env, params }) {
  await limiterInvitations(env, request);
  const l = await env.DB.prepare(
    `SELECT p.id, p.titre, p.etat, h.pseudo AS hote, s.fiche FROM parties p JOIN comptes h ON h.id = p.hote_id
     LEFT JOIN scenarios s ON s.id = p.scenario_id WHERE p.id = ?1`
  ).bind(String(params.code).toUpperCase()).first();
  if (!l) throw new ErreurApi("introuvable", "Aucune partie avec ce code");
  const liste = await inscrits(env, l.id);
  return { titre: l.titre, accroche: lireJson(l.fiche).accroche ?? "", hote: l.hote ?? null, inscrits: liste.map((i) => i.pseudo).filter(Boolean), etat: l.etat, identites: !!lireJson(l.fiche).identites };
}

/** Vérificateur sémantique des scénarios (lot E), s'il est livré : `verifierScenario(s)` → { ok, erreurs }. */
async function verificateur() {
  try { return (await import("./scenario/verifier.js")).verifierScenario ?? null; } catch { return null; }
}

async function deposerScenario({ env, compte, params, corps, url }) {
  if (corps.id !== params.scenario) throw new ErreurApi("requete_invalide", "L'identifiant du scénario ne correspond pas à l'adresse");
  const r = valider(schemaScenario, corps);
  if (!r.ok) throw new ErreurApi("requete_invalide", "Scénario non conforme au schéma", r.erreurs.slice(0, 50));
  const verifier = await verificateur();
  if (verifier) {
    const v = await verifier(corps);
    if (!v.ok) throw new ErreurApi("requete_invalide", "Scénario incohérent", (v.erreurs || []).slice(0, 50));
  }
  const visibilite = url.searchParams.get("visibilite");
  if (visibilite && !VISIBILITES.includes(visibilite)) throw new ErreurApi("requete_invalide", `visibilite : ${VISIBILITES.join(", ")}`);
  await env.DB.prepare(
    `INSERT INTO scenarios (id, titre, fiche, contenu, proprietaire_id, visibilite, maj_le) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
     ON CONFLICT (id) DO UPDATE SET titre = excluded.titre, fiche = excluded.fiche, contenu = excluded.contenu, maj_le = excluded.maj_le,
       visibilite = CASE WHEN ?8 THEN excluded.visibilite ELSE scenarios.visibilite END`
  ).bind(corps.id, corps.fiche.titre, JSON.stringify(corps.fiche), JSON.stringify(corps), compte.id, visibilite || "prive", Date.now(), visibilite ? 1 : 0).run();
  const l = await env.DB.prepare("SELECT visibilite FROM scenarios WHERE id = ?1").bind(corps.id).first();
  return { scenario: { id: corps.id, fiche: corps.fiche, visibilite: l.visibilite } };
}

export const routes = {
  "GET /api/scenarios": async ({ env, compte }) => {
    const { results } = await env.DB.prepare(`SELECT s.id, s.fiche FROM scenarios s WHERE ${peutVoirScenario(compte)} ORDER BY s.titre`).bind(compte.id).all();
    return { scenarios: results.map((s) => ({ id: s.id, fiche: lireJson(s.fiche) })) };
  },
  "GET /api/parties": async ({ env, compte }) => {
    const { results } = await env.DB.prepare(
      `${SELECT_PARTIE} WHERE p.hote_id = ?1 OR EXISTS (SELECT 1 FROM participations x WHERE x.partie_id = p.id AND x.compte_id = ?1 AND x.exclu = 0)
       ORDER BY p.cree_le DESC, p.rowid DESC LIMIT 100`
    ).bind(compte.id).all();
    return { parties: results.map(resumePartie) };
  },
  "POST /api/parties": creerPartie,
  "GET /api/invitations/:code": invitation,
  "GET /api/parties/:id": detail,
  "POST /api/parties/:id/rejoindre": rejoindre,
  "PUT /api/parties/:id/identite": changerIdentite,
  "POST /api/parties/:id/exclure": exclure,
  "POST /api/parties/:id/lancer": lancer,
  "POST /api/admin/parties/:id/arreter": async ({ env, params }) => {
    const l = await lirePartie(env, params.id);
    if (!["attente", "en_cours"].includes(l.etat)) throw new ErreurApi("conflit", "La partie est déjà terminée");
    await env.DB.prepare("UPDATE parties SET etat = 'arretee', fini_le = ?2, prochain_tour_le = NULL WHERE id = ?1").bind(l.id, Date.now()).run();
    return { partie: resumePartie(await lirePartie(env, l.id)) };
  },
  "PUT /api/admin/scenarios/:scenario": deposerScenario,
};
