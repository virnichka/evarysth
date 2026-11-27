// Lot B — routes de jeu : contrôle de participation (D1), puis appel RPC au Durable Object de la partie (partie.js).
import { ErreurApi } from "./http.js";

async function salle(env, partieId, compte) {
  if (!env.DB || !env.PARTIE) throw new ErreurApi("erreur_serveur", "Jeu indisponible pour le moment.");
  const ligne = await env.DB.prepare(
    "SELECT t.etat AS etat FROM participations p JOIN parties t ON t.id = p.partie_id WHERE p.partie_id = ?1 AND p.compte_id = ?2 AND p.exclu = 0"
  ).bind(partieId, compte.id).first();
  if (!ligne) throw new ErreurApi("interdit", "Vous ne participez pas à cette partie.");
  if (ligne.etat === "attente") throw new ErreurApi("conflit", "La partie n'est pas encore lancée.");
  if (ligne.etat === "arretee") throw new ErreurApi("conflit", "Cette partie a été arrêtée.");
  return env.PARTIE.get(env.PARTIE.idFromName(partieId));
}

/** Réponse du Durable Object : `{ erreur: { code, message } }` devient une erreur de l'API. */
function rendre(r) {
  if (r && r.erreur) throw new ErreurApi(r.erreur.code, r.erreur.message);
  return r;
}

const demande = (route, extra = {}) => async ({ env, params, compte, corps }) => {
  const stub = await salle(env, params.id, compte);
  return rendre(await stub.agir(compte.id, { ...corps, ...extra, route }));
};
/** Tour suivant à la demande : hôte de la partie ou admin (sans être inscrit), quel que soit le rythme. */
async function avancer({ env, params, compte }) {
  if (!env.DB || !env.PARTIE) throw new ErreurApi("erreur_serveur", "Jeu indisponible pour le moment.");
  const id = String(params.id).toUpperCase();
  const l = await env.DB.prepare("SELECT etat, hote_id FROM parties WHERE id = ?1").bind(id).first();
  if (!l) throw new ErreurApi("introuvable", "Partie introuvable");
  if (l.hote_id !== compte.id && compte.role !== "admin") throw new ErreurApi("interdit", "Réservé à l'hôte de la partie");
  if (l.etat === "attente") throw new ErreurApi("conflit", "La partie n'est pas encore lancée.");
  if (l.etat !== "en_cours") throw new ErreurApi("action_impossible", "La partie est terminée.");
  return rendre(await env.PARTIE.get(env.PARTIE.idFromName(id)).forcer(Date.now()));
}

const champ = (corps, nom) => (corps && typeof corps[nom] === "string" ? corps[nom] : undefined);
/** `crimes` d'un vote : { crimeId: { coupable, justification } } réduit aux textes (le moteur contrôle le reste). */
function reponsesParCrime(corps) {
  const c = corps?.crimes;
  if (c == null) return undefined;
  if (typeof c !== "object" || Array.isArray(c)) return []; // refusé par le moteur
  return Object.fromEntries(Object.entries(c).slice(0, 10).map(([id, r]) => [id, { coupable: champ(r, "coupable"), justification: champ(r, "justification") }]));
}

export const routes = {
  "GET /api/parties/:id/etat": async ({ env, params, compte }) => rendre(await (await salle(env, params.id, compte)).vue(compte.id)),
  "POST /api/parties/:id/actions": async ({ env, params, compte, corps }) => {
    const stub = await salle(env, params.id, compte);
    const d = { type: champ(corps, "type"), lieu: champ(corps, "lieu"), element: champ(corps, "element"), personnage: champ(corps, "personnage"), cible: champ(corps, "cible") };
    return rendre(await stub.agir(compte.id, { ...d, route: "actions" }));
  },
  "POST /api/parties/:id/questions": async ({ env, params, compte, corps }) => {
    const stub = await salle(env, params.id, compte);
    return rendre(await stub.agir(compte.id, { route: "questions", personnage: champ(corps, "personnage"), texte: champ(corps, "texte"), indice: champ(corps, "indice") }));
  },
  "POST /api/parties/:id/indices/:indice/donner": async ({ env, params, compte, corps }) =>
    rendre(await (await salle(env, params.id, compte)).agir(compte.id, { route: "donner", indice: params.indice, a: champ(corps, "a") })),
  "POST /api/parties/:id/indices/:indice/montrer": async ({ env, params, compte, corps }) =>
    rendre(await (await salle(env, params.id, compte)).agir(compte.id, { route: "montrer", indice: params.indice, a: champ(corps, "a") })),
  "GET /api/parties/:id/messages": async ({ env, params, compte, url }) =>
    rendre(await (await salle(env, params.id, compte)).agir(compte.id, { route: "lire_messages", avec: url.searchParams.get("avec") || null })),
  "POST /api/parties/:id/messages": async ({ env, params, compte, corps }) =>
    rendre(await (await salle(env, params.id, compte)).agir(compte.id, { route: "messages", a: champ(corps, "a"), texte: champ(corps, "texte") })),
  "POST /api/parties/:id/vote": async ({ env, params, compte, corps }) =>
    rendre(await (await salle(env, params.id, compte)).agir(compte.id, { route: "vote", coupable: champ(corps, "coupable"), justification: champ(corps, "justification"), crimes: reponsesParCrime(corps) })),
  "GET /api/parties/:id/revelation": demande("revelation"),
  "POST /api/parties/:id/avancer": avancer,
};
