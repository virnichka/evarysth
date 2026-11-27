// Accès à l'API du contrat (jeu/docs/contrats.md). En mode démonstration (`?demo` dans l'adresse, et seulement
// alors), les requêtes sont servies par la fausse API du navigateur (site/demo/api.js).
export const DEMO = new URLSearchParams(location.search).has("demo");

export class ErreurApi extends Error {
  constructor(code, message, statut, details) {
    super(message || "Une erreur est survenue.");
    this.code = code || "erreur_serveur";
    this.statut = statut || 500;
    this.details = details;
  }
  get bientot() { return this.code === "non_implemente"; }
}

let fausse = null;
async function transport(methode, chemin, corps) {
  if (DEMO) {
    fausse ??= (await import("../demo/api.js")).creerFausseApi(sessionStorage);
    return fausse.traiter(methode, chemin, corps);
  }
  const r = await fetch(chemin, {
    method: methode,
    credentials: "same-origin",
    cache: "no-store",
    headers: corps === undefined ? {} : { "content-type": "application/json" },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  let donnees = null;
  if (r.status !== 204) { try { donnees = await r.json(); } catch { donnees = null; } }
  return { statut: r.status, donnees };
}

/** Appel d'API : renvoie l'objet JSON (ou null pour 204), lève ErreurApi sinon. */
export async function api(methode, chemin, corps) {
  let rep;
  try { rep = await transport(methode, chemin, corps); }
  catch { throw new ErreurApi("hors_ligne", "Connexion impossible. Vérifiez votre réseau puis réessayez.", 0); }
  if (rep.statut >= 200 && rep.statut < 300) return rep.donnees;
  const e = rep.donnees?.erreur;
  if (rep.statut === 501 || e?.code === "non_implemente") throw new ErreurApi("non_implemente", "Bientôt disponible.", 501);
  throw new ErreurApi(e?.code, e?.message || `Erreur ${rep.statut}`, rep.statut, e?.details);
}

export const get = (c) => api("GET", c);
export const post = (c, corps = {}) => api("POST", c, corps);
export const patch = (c, corps) => api("PATCH", c, corps);
export const put = (c, corps) => api("PUT", c, corps);
export const del = (c) => api("DELETE", c);
