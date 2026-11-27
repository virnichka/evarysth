// Lot A — connexion par code e-mail, compte, hôtes. Routes : site/commun/contrat.js (lot "A").
import { LIMITES } from "../../site/commun/contrat.js";
import { ErreurApi, json } from "./http.js";
import { sha256, aleatoire, ouvrirSession, fermerSession, formeCompte, COOKIE_EFFACE } from "./session.js";
import { envoyerEmail, emailCode } from "./email.js";

const HEURE = 3_600_000;
const MINUTE = 60_000;
export const ENVOIS_PAR_IP_ET_HEURE = 20;
export const PSEUDO_PARTI = "Joueur parti";

/** E-mail normalisé (minuscules, sans espaces) ou erreur 400. */
export function normaliserEmail(brut) {
  const e = typeof brut === "string" ? brut.trim().toLowerCase() : "";
  if (e.length > 254 || !/^[^\s@"<>,;:()\\[\]]+@[^\s@"<>,;:()\\[\]]+\.[a-z0-9-]{2,}$/.test(e)) {
    throw new ErreurApi("requete_invalide", "Adresse e-mail invalide");
  }
  return e;
}

function codeAleatoire() {
  // Tirage sans biais de modulo : rejet au-delà du plus grand multiple de 10^n.
  const n = 10 ** LIMITES.codeChiffres, borne = Math.floor(2 ** 32 / n) * n, t = new Uint32Array(1);
  do crypto.getRandomValues(t); while (t[0] >= borne);
  return String(t[0] % n).padStart(LIMITES.codeChiffres, "0");
}

const hacherCode = (email, code) => sha256(`code:${email}:${code}`);

/** Crée un compte (rôle donné) s'il n'existe pas ; renvoie sa ligne. */
export async function compteParEmail(env, email, { creer = false, role = "joueur", maintenant = Date.now() } = {}) {
  if (creer) {
    await env.DB.prepare("INSERT INTO comptes (id, email, role, cree_le) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (email) DO NOTHING")
      .bind(`c_${aleatoire(12)}`, email, role, maintenant).run();
  }
  return env.DB.prepare("SELECT id, email, pseudo, role, reglages FROM comptes WHERE email = ?1").bind(email).first();
}

/**
 * Plafond par IP (table `limites`, clé hachée) : compte et enregistre l'événement en une seule requête.
 * @returns {Promise<boolean>} true si l'événement est accepté.
 */
export async function consommer(env, request, { prefixe, max, fenetreMs }, maintenant = Date.now()) {
  const cle = await sha256(`${prefixe}:${request.headers.get("cf-connecting-ip") || "inconnue"}`);
  const [, r] = await env.DB.batch([
    env.DB.prepare("DELETE FROM limites WHERE le < ?1").bind(maintenant - HEURE),
    env.DB.prepare("INSERT INTO limites (cle, le) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM limites WHERE cle = ?1 AND le >= ?3) < ?4")
      .bind(cle, maintenant, maintenant - fenetreMs, max),
  ]);
  return r.meta.changes === 1;
}

async function demanderCode({ request, env, corps }) {
  const email = normaliserEmail(corps.email);
  const maintenant = Date.now();
  const ipHash = await sha256(`ip:${request.headers.get("cf-connecting-ip") || "inconnue"}`);
  const code = codeAleatoire();
  // Comptage et enregistrement atomiques (une transaction) : l'envoi n'est inscrit que sous les deux plafonds, puis le
  // code n'est remplacé que si cet envoi l'a été (`changes()` de l'instruction précédente).
  const res = await env.DB.batch([
    env.DB.prepare("DELETE FROM envois_codes WHERE envoye_le < ?1").bind(maintenant - HEURE),
    env.DB.prepare("DELETE FROM limites WHERE le < ?1").bind(maintenant - HEURE),
    env.DB.prepare("DELETE FROM codes WHERE expire_le < ?1").bind(maintenant),
    env.DB.prepare(`INSERT INTO limites (cle, le) SELECT ?1, ?2
      WHERE (SELECT COUNT(*) FROM limites WHERE cle = ?1 AND le >= ?3) < ?4
        AND (SELECT COUNT(*) FROM envois_codes WHERE email = ?5 AND envoye_le >= ?3) < ?6`)
      .bind(ipHash, maintenant, maintenant - HEURE, ENVOIS_PAR_IP_ET_HEURE, email, LIMITES.codeEnvoisParHeure),
    env.DB.prepare("INSERT INTO envois_codes (email, envoye_le) SELECT ?1, ?2 WHERE changes() = 1").bind(email, maintenant),
    env.DB.prepare(`INSERT INTO codes (email, code_hash, expire_le, essais) SELECT ?1, ?2, ?3, 0 WHERE changes() = 1
      ON CONFLICT (email) DO UPDATE SET code_hash = excluded.code_hash, expire_le = excluded.expire_le, essais = 0`)
      .bind(email, await hacherCode(email, code), maintenant + LIMITES.codeValiditeMin * MINUTE),
  ]);
  if (res[3].meta.changes !== 1) throw new ErreurApi("trop_de_demandes", "Trop de codes demandés : réessayez dans une heure.");
  await envoyerEmail(env, { a: email, ...emailCode(env, code) });
  return undefined; // 204, que l'adresse ait un compte ou non
}

async function verifierCode({ request, env, corps }) {
  const email = normaliserEmail(corps.email);
  const code = typeof corps.code === "string" || typeof corps.code === "number" ? String(corps.code).replace(/\s/g, "") : "";
  if (!new RegExp(`^\\d{${LIMITES.codeChiffres}}$`).test(code)) throw new ErreurApi("code_invalide", "Le code contient 6 chiffres.");
  const maintenant = Date.now();
  // L'essai est compté avant la comparaison (deux requêtes simultanées ne dépassent pas le plafond).
  const ligne = await env.DB.prepare("UPDATE codes SET essais = essais + 1 WHERE email = ?1 RETURNING code_hash, expire_le, essais").bind(email).first();
  if (!ligne) throw new ErreurApi("code_invalide", "Code incorrect : demandez-en un nouveau.");
  if (ligne.expire_le <= maintenant || ligne.essais > LIMITES.codeEssais) {
    await env.DB.prepare("DELETE FROM codes WHERE email = ?1").bind(email).run();
    throw new ErreurApi("code_expire", ligne.expire_le <= maintenant ? "Code expiré : demandez-en un nouveau." : "Trop d'essais : demandez un nouveau code.");
  }
  if (ligne.code_hash !== (await hacherCode(email, code))) {
    const restants = LIMITES.codeEssais - ligne.essais;
    if (restants <= 0) await env.DB.prepare("DELETE FROM codes WHERE email = ?1").bind(email).run();
    throw new ErreurApi("code_invalide", restants > 0 ? `Code incorrect (encore ${restants} essai${restants > 1 ? "s" : ""}).` : "Code incorrect : demandez un nouveau code.");
  }
  await env.DB.prepare("DELETE FROM codes WHERE email = ?1").bind(email).run();
  const compte = await compteParEmail(env, email, { creer: true, maintenant });
  const cookie = await ouvrirSession(env, compte.id, request, maintenant);
  return json({ compte: formeCompte(compte) }, 200, { "set-cookie": cookie });
}

/** Pseudo nettoyé (espaces resserrés, sans caractère de contrôle) ou erreur 400. */
export function normaliserPseudo(brut) {
  const p = typeof brut === "string" ? brut.normalize("NFC").replace(/\s+/g, " ").trim() : "";
  if (!p || [...p].length > LIMITES.pseudoMax) throw new ErreurApi("requete_invalide", `Pseudo de 1 à ${LIMITES.pseudoMax} caractères`);
  if (/[\p{Cc}\p{Cf}<>]/u.test(p)) throw new ErreurApi("requete_invalide", "Caractères non permis dans le pseudo");
  if (p.toLowerCase() === PSEUDO_PARTI.toLowerCase()) throw new ErreurApi("requete_invalide", "Ce pseudo est réservé");
  return p;
}

async function modifierMoi({ env, compte, corps }) {
  const champs = [], valeurs = [];
  if (corps.pseudo !== undefined) {
    const pseudo = normaliserPseudo(corps.pseudo);
    // Unique dans chaque partie non terminée où le joueur est inscrit ; figé pendant un lancement (lance_le posé, état
    // encore « attente ») pour que la liste lue par `lancer` ne change pas. Contrôle et écriture en une requête.
    const r = await env.DB.prepare(
      `UPDATE comptes SET pseudo = ?2 WHERE id = ?1
       AND NOT EXISTS (SELECT 1 FROM participations moi JOIN parties p ON p.id = moi.partie_id AND p.etat IN ('attente', 'en_cours')
         JOIN participations autre ON autre.partie_id = moi.partie_id AND autre.compte_id <> moi.compte_id AND autre.exclu = 0
         JOIN comptes c ON c.id = autre.compte_id AND c.pseudo = ?2 COLLATE NOCASE
         WHERE moi.compte_id = ?1 AND moi.exclu = 0)
       AND NOT EXISTS (SELECT 1 FROM participations moi JOIN parties p ON p.id = moi.partie_id
         WHERE moi.compte_id = ?1 AND moi.exclu = 0 AND p.etat = 'attente' AND p.lance_le IS NOT NULL)`
    ).bind(compte.id, pseudo).run();
    if (!r.meta.changes) {
      const enLancement = await env.DB.prepare(
        `SELECT 1 AS ok FROM participations moi JOIN parties p ON p.id = moi.partie_id
         WHERE moi.compte_id = ?1 AND moi.exclu = 0 AND p.etat = 'attente' AND p.lance_le IS NOT NULL`
      ).bind(compte.id).first();
      if (enLancement) throw new ErreurApi("partie_lancee", "Une de vos parties démarre : réessayez dans un instant.");
      const pris = await env.DB.prepare(
        `SELECT p.titre FROM participations moi JOIN parties p ON p.id = moi.partie_id AND p.etat IN ('attente', 'en_cours')
         JOIN participations autre ON autre.partie_id = moi.partie_id AND autre.compte_id <> moi.compte_id AND autre.exclu = 0
         JOIN comptes c ON c.id = autre.compte_id AND c.pseudo = ?2 COLLATE NOCASE
         WHERE moi.compte_id = ?1 AND moi.exclu = 0 LIMIT 1`
      ).bind(compte.id, pseudo).first();
      throw new ErreurApi("conflit", pris ? `Ce pseudo est déjà pris dans la partie « ${pris.titre} ».` : "Pseudo non enregistré : réessayez.");
    }
  }
  if (corps.reglages !== undefined) {
    const r = corps.reglages;
    if (!r || typeof r !== "object" || Array.isArray(r)) throw new ErreurApi("requete_invalide", "Réglages : objet attendu");
    const texte = JSON.stringify(r);
    if (texte.length > 2000) throw new ErreurApi("requete_invalide", "Réglages trop volumineux");
    champs.push("reglages"); valeurs.push(texte);
  }
  if (champs.length) {
    await env.DB.prepare(`UPDATE comptes SET ${champs.map((c, i) => `${c} = ?${i + 2}`).join(", ")} WHERE id = ?1`).bind(compte.id, ...valeurs).run();
  }
  const ligne = await env.DB.prepare("SELECT id, email, pseudo, role, reglages FROM comptes WHERE id = ?1").bind(compte.id).first();
  return { compte: formeCompte(ligne) };
}

/**
 * Suppression du compte : sessions, codes, participations et parties non lancées. S'il reste des traces dans des parties
 * lancées (joueur ou hôte), le compte devient « Joueur parti » : e-mail effacé, plus aucune session possible.
 */
async function supprimerMoi({ env, compte }) {
  const id = compte.id;
  if (compte.role === "admin") {
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM comptes WHERE role = 'admin'").first();
    if (n <= 1) throw new ErreurApi("interdit", "Dernier administrateur : désignez-en un autre avant de supprimer ce compte.");
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE compte_id = ?1").bind(id),
    env.DB.prepare("DELETE FROM codes WHERE email = ?1").bind(compte.email),
    env.DB.prepare("DELETE FROM envois_codes WHERE email = ?1").bind(compte.email),
    env.DB.prepare("DELETE FROM parties WHERE hote_id = ?1 AND etat = 'attente'").bind(id),
    env.DB.prepare("DELETE FROM participations WHERE compte_id = ?1 AND partie_id IN (SELECT id FROM parties WHERE etat = 'attente')").bind(id),
  ]);
  const reste = await env.DB.prepare(
    "SELECT (SELECT COUNT(*) FROM participations WHERE compte_id = ?1) + (SELECT COUNT(*) FROM parties WHERE hote_id = ?1) AS n"
  ).bind(id).first();
  if (reste.n > 0) {
    await env.DB.prepare("UPDATE comptes SET email = ?2, pseudo = ?3, role = 'joueur', reglages = '{}' WHERE id = ?1")
      .bind(id, `parti:${id}`, PSEUDO_PARTI).run();
    await env.DB.prepare("UPDATE participations SET alerte_email = 0, alerte_notif = 0 WHERE compte_id = ?1").bind(id).run();
    // Participation conservée : le Durable Object de chaque partie en cours marque le joueur « Joueur parti » (quitter).
    const { results } = await env.DB.prepare(
      "SELECT p.id FROM participations pa JOIN parties p ON p.id = pa.partie_id WHERE pa.compte_id = ?1 AND pa.exclu = 0 AND p.etat = 'en_cours'"
    ).bind(id).all();
    for (const { id: partieId } of results) {
      try {
        const r = await env.PARTIE.get(env.PARTIE.idFromName(partieId)).quitter(id);
        if (r?.erreur) console.error("quitter refusé", partieId, r.erreur.code);
      } catch (e) {
        console.error("quitter impossible", partieId, e?.message || e);
      }
    }
  } else {
    await env.DB.prepare("DELETE FROM comptes WHERE id = ?1").bind(id).run();
  }
  return json(null, 204, { "set-cookie": COOKIE_EFFACE });
}

const formeHote = (l) => ({ id: l.id, email: l.email, pseudo: l.pseudo ?? null, role: l.role });

export const routes = {
  "POST /api/auth/code": demanderCode,
  "POST /api/auth/verifier": verifierCode,
  "POST /api/auth/deconnexion": async ({ request, env }) => {
    await fermerSession(request, env);
    return json(null, 204, { "set-cookie": COOKIE_EFFACE });
  },
  "GET /api/moi": async ({ compte }) => ({ compte }),
  "PATCH /api/moi": modifierMoi,
  "DELETE /api/moi": supprimerMoi,

  "GET /api/admin/hotes": async ({ env }) => {
    const { results } = await env.DB.prepare("SELECT id, email, pseudo, role FROM comptes WHERE role IN ('hote', 'admin') ORDER BY role, email").all();
    return { hotes: results.map(formeHote) };
  },
  "POST /api/admin/hotes": async ({ env, corps }) => {
    const email = normaliserEmail(corps.email);
    const ligne = await compteParEmail(env, email, { creer: true, role: "hote" });
    if (ligne.role === "joueur") await env.DB.prepare("UPDATE comptes SET role = 'hote' WHERE id = ?1").bind(ligne.id).run();
    return { hote: formeHote({ ...ligne, role: ligne.role === "admin" ? "admin" : "hote" }) };
  },
  "DELETE /api/admin/hotes/:compte": async ({ env, params }) => {
    const ligne = await env.DB.prepare("SELECT role FROM comptes WHERE id = ?1").bind(params.compte).first();
    if (!ligne) throw new ErreurApi("introuvable", "Compte inconnu");
    if (ligne.role === "admin") throw new ErreurApi("interdit", "Un administrateur ne se retire pas ici");
    await env.DB.prepare("UPDATE comptes SET role = 'joueur' WHERE id = ?1 AND role = 'hote'").bind(params.compte).run();
    return undefined;
  },
};
