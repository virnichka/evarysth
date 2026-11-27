// Lot F — journal, réglages d'alertes, désinscription, e-mail du récit (appelé par le moteur après chaque tour).
// Au plus un e-mail par jour (calendaire, Europe/Paris) et par partie et par joueur : `participations.dernier_email_le`.
// Lien de désinscription : jeton `<partie>.<compte>.<signature>`, HMAC-SHA256 avec un secret tiré une fois et gardé dans D1.
import { ErreurApi } from "./http.js";
import { envoyerEmail, gabarit, echapper, masquer } from "./email.js";

const ENVOIS_EN_PARALLELE = 4;
const FUSEAU = "Europe/Paris";
const jourDe = (ms) => (ms == null ? null : new Intl.DateTimeFormat("fr-CA", { timeZone: FUSEAU }).format(new Date(ms)));
const site = (env) => (env.SITE_URL || "https://jeu.evarysth.fr").replace(/\/$/, "");
const signature = (env) => env.EMAIL_NOM || "Evarysth — Enquêtes";

// ---------- Jeton signé ----------

const b64url = (octets) => btoa(String.fromCharCode(...new Uint8Array(octets))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function deB64url(t) {
  const s = atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

const cles = new WeakMap();
/** Clé HMAC de la base : tirée au premier besoin (crypto), conservée dans la table `configuration`. */
async function cleHmac(env) {
  if (cles.has(env.DB)) return cles.get(env.DB);
  const tirage = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare("INSERT INTO configuration (cle, valeur) VALUES ('secret_desinscription', ?1) ON CONFLICT (cle) DO NOTHING").bind(tirage).run();
  const secret = await env.DB.prepare("SELECT valeur FROM configuration WHERE cle = 'secret_desinscription'").first("valeur");
  const cle = crypto.subtle.importKey("raw", deB64url(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  cles.set(env.DB, cle);
  return cle;
}
const message = (partieId, compteId) => new TextEncoder().encode(`desinscription:${partieId}:${compteId}`);

export async function jetonDesinscription(env, partieId, compteId) {
  const sig = await crypto.subtle.sign("HMAC", await cleHmac(env), message(partieId, compteId));
  return `${partieId}.${compteId}.${b64url(sig)}`;
}

/** → { partieId, compteId } si le jeton est authentique, sinon null (vérification à temps constant). */
export async function lireJeton(env, jeton) {
  const parts = typeof jeton === "string" && jeton.length <= 300 ? jeton.split(".") : [];
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return null;
  const [partieId, compteId, sig] = parts;
  let octets;
  try { octets = deB64url(sig); } catch { return null; }
  const ok = await crypto.subtle.verify("HMAC", await cleHmac(env), octets, message(partieId, compteId));
  return ok ? { partieId, compteId } : null;
}

// ---------- Routes ----------

async function participation(env, partieId, compte) {
  if (!env.DB) throw new ErreurApi("erreur_serveur", "Jeu indisponible pour le moment.");
  const ligne = await env.DB.prepare(
    `SELECT t.etat AS etat, p.alerte_email AS email, p.alerte_notif AS notif FROM participations p JOIN parties t ON t.id = p.partie_id
     WHERE p.partie_id = ?1 AND p.compte_id = ?2 AND p.exclu = 0`
  ).bind(partieId, compte.id).first();
  if (!ligne) throw new ErreurApi("interdit", "Vous ne participez pas à cette partie.");
  return ligne;
}
const alertesDe = (l) => ({ email: !!l.email, notif: !!l.notif });

async function journal({ env, params, compte }) {
  const l = await participation(env, params.id, compte);
  if (l.etat === "attente") throw new ErreurApi("conflit", "La partie n'est pas encore lancée.");
  if (!env.PARTIE) throw new ErreurApi("erreur_serveur", "Jeu indisponible pour le moment.");
  const r = await env.PARTIE.get(env.PARTIE.idFromName(params.id)).journal(compte.id);
  if (r?.erreur) throw new ErreurApi(r.erreur.code, r.erreur.message);
  return { tours: r?.tours || [], alertes: alertesDe(l) };
}

async function reglerAlertes({ env, params, compte, corps }) {
  const l = await participation(env, params.id, compte);
  const champs = ["email", "notif"].filter((c) => corps[c] !== undefined);
  if (!champs.length || champs.some((c) => typeof corps[c] !== "boolean")) {
    throw new ErreurApi("requete_invalide", "Indiquez « email » ou « notif » (vrai ou faux).");
  }
  const suite = { ...alertesDe(l), ...Object.fromEntries(champs.map((c) => [c, corps[c]])) };
  await env.DB.prepare("UPDATE participations SET alerte_email = ?3, alerte_notif = ?4 WHERE partie_id = ?1 AND compte_id = ?2")
    .bind(params.id, compte.id, suite.email ? 1 : 0, suite.notif ? 1 : 0).run();
  return { alertes: suite };
}

/** Petite page de confirmation, sans script ni ressource externe. */
function page(env, statut, titre, texte) {
  const corps = `<h1 style="margin:0 0 12px;font-size:22px;font-weight:normal">${echapper(titre)}</h1>
<p style="margin:0 0 20px;font-size:16px;line-height:1.5">${echapper(texte)}</p>
<p style="margin:0"><a href="${echapper(site(env))}/" style="color:#1d1b18">Retour au jeu</a></p>`;
  return new Response(gabarit(env, titre, corps), {
    status: statut,
    headers: {
      "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    },
  });
}

async function desinscription({ env, url }) {
  if (!env.DB) return page(env, 503, "Service indisponible", "Réessayez dans un instant.");
  const j = await lireJeton(env, url.searchParams.get("jeton"));
  if (!j) return page(env, 400, "Lien invalide", "Ce lien de désinscription n'est pas valable. Vous pouvez couper les e-mails depuis le journal de la partie.");
  await env.DB.prepare("UPDATE participations SET alerte_email = 0 WHERE partie_id = ?1 AND compte_id = ?2").bind(j.partieId, j.compteId).run();
  const titre = await env.DB.prepare("SELECT titre FROM parties WHERE id = ?1").bind(j.partieId).first("titre");
  return page(env, 200, "E-mails coupés", `Vous ne recevrez plus d'e-mail pour la partie${titre ? ` « ${titre} »` : ""}. Vous pouvez les réactiver depuis son journal.`);
}

export const routes = {
  "GET /api/parties/:id/journal": journal,
  "PATCH /api/parties/:id/alertes": reglerAlertes,
  "GET /api/desinscription": desinscription,
};

// ---------- E-mails après le tour ----------

function emailTour(env, { partie, pseudo, texte, revelation, jeton }) {
  const lien = `${site(env)}/partie/${encodeURIComponent(partie.id)}/${revelation ? "revelation" : "journal"}`;
  const stop = `${site(env)}/api/desinscription?jeton=${encodeURIComponent(jeton)}`;
  const sujet = revelation ? `La vérité est révélée : ${partie.titre}` : `Tour ${partie.tour} : ${partie.titre}`;
  const salut = pseudo ? `Bonjour ${pseudo},` : "Bonjour,";
  const intro = revelation
    ? `L'enquête « ${partie.titre} » est terminée : la vérité est révélée.`
    : `Voici votre récit du tour ${partie.tour} de « ${partie.titre} ».`;
  const bouton = revelation ? "Découvrir la vérité" : "Ouvrir le journal";
  const texteBrut = `${salut}\n\n${intro}\n\n${revelation ? "" : `${texte}\n\n`}${bouton} : ${lien}\n\n` +
    `Ne plus recevoir d'e-mail pour cette partie : ${stop}\n\n${signature(env)}`;
  const paragraphes = revelation ? "" : String(texte).split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55">${echapper(p).replace(/\n/g, "<br>")}</p>`).join("\n");
  const html = gabarit(env, sujet, `<p style="margin:0 0 12px;font-size:16px">${echapper(salut)}</p>
<p style="margin:0 0 18px;font-size:16px">${echapper(intro)}</p>
${paragraphes}
<p style="margin:6px 0 20px"><a href="${echapper(lien)}" style="display:inline-block;background:#1d1b18;color:#fffdf8;text-decoration:none;padding:12px 20px;border-radius:6px;font-size:15px">${bouton}</a></p>
<p style="margin:0;font-size:12px;color:#7a7163"><a href="${echapper(stop)}" style="color:#7a7163">Ne plus recevoir d'e-mail pour cette partie</a></p>`);
  return { sujet, texte: texteBrut, html };
}

async function parLots(liste, n, f) {
  const file = [...liste];
  await Promise.all(Array.from({ length: Math.min(n, file.length) }, async () => { while (file.length) await f(file.shift()); }));
}

/**
 * Appelé par le Durable Object après chaque tour (et une fois à la révélation, `recits` vide).
 * @param partie { id, titre, etat, phase, tour, nbTours, prochainTourLe, joueurs: [ { compteId, pseudo, parti } ] }
 * @param recits [ { compteId, pseudo, tour, texte } ] (récit du tour écoulé, par joueur)
 * Ne lève jamais : les erreurs sont journalisées, le tour n'est pas bloqué.
 */
export async function apresTour(env, partie, recits, { maintenant = Date.now() } = {}) {
  try {
    if (!env.DB || !partie?.id) return;
    const revelation = partie.etat === "finie";
    if (!revelation && !recits?.length) return;
    const reglages = await env.DB.prepare("SELECT reglages FROM parties WHERE id = ?1").bind(partie.id).first("reglages");
    if (!reglages || JSON.parse(reglages).duree === "soiree") return; // Soirée : joueurs en ligne, seul l'e-mail de lancement part
    const partis = new Set((partie.joueurs || []).filter((j) => j.parti).map((j) => j.compteId));
    const textes = new Map((recits || []).map((r) => [r.compteId, r.texte]));
    const { results = [] } = await env.DB.prepare(
      `SELECT pa.compte_id AS compteId, c.email, c.pseudo, pa.dernier_email_le AS dernier FROM participations pa
       JOIN comptes c ON c.id = pa.compte_id WHERE pa.partie_id = ?1 AND pa.exclu = 0 AND pa.alerte_email = 1`
    ).bind(partie.id).all();
    const jour = jourDe(maintenant);
    const cibles = results.filter((l) => !partis.has(l.compteId) && String(l.email || "").includes("@") && jourDe(l.dernier) !== jour
      && (revelation || textes.has(l.compteId)));
    await parLots(cibles, ENVOIS_EN_PARALLELE, async (l) => {
      // Réservation du créneau du jour (comparer-et-échanger) : deux tours rapprochés n'envoient qu'un e-mail.
      const pris = await env.DB.prepare("UPDATE participations SET dernier_email_le = ?3 WHERE partie_id = ?1 AND compte_id = ?2 AND dernier_email_le IS ?4")
        .bind(partie.id, l.compteId, maintenant, l.dernier ?? null).run();
      if (!pris.meta?.changes) return;
      try {
        const jeton = await jetonDesinscription(env, partie.id, l.compteId);
        await envoyerEmail(env, { a: l.email, ...emailTour(env, { partie, pseudo: l.pseudo, texte: textes.get(l.compteId), revelation, jeton }) });
      } catch (e) {
        console.error(`e-mail ${revelation ? "de révélation" : "de récit"} non envoyé (${partie.id}, ${masquer(l.email)}) :`, e?.message || e);
        await env.DB.prepare("UPDATE participations SET dernier_email_le = ?3 WHERE partie_id = ?1 AND compte_id = ?2 AND dernier_email_le = ?4")
          .bind(partie.id, l.compteId, l.dernier ?? null, maintenant).run().catch(() => {});
      }
    });
  } catch (e) {
    console.error("alertes après le tour", partie?.id, e?.stack || e);
  }
}
