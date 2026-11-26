// Réponses et lecture des requêtes de l'API du jeu.
import { ERREURS, LIMITES } from "../../site/commun/contrat.js";

const ENTETES = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

export function json(donnees, statut = 200, entetes = {}) {
  return new Response(statut === 204 ? null : JSON.stringify(donnees), { status: statut, headers: { ...ENTETES, ...entetes } });
}

/** Erreur métier : levée dans un gestionnaire, transformée en `{ erreur: { code, message } }` par le routeur. */
export class ErreurApi extends Error {
  constructor(code, message = code, details) {
    super(message);
    this.code = ERREURS[code] ? code : "erreur_serveur";
    this.statut = ERREURS[this.code];
    this.details = details;
  }
}

export function erreur(code, message = code, details) {
  const e = new ErreurApi(code, message, details);
  return json({ erreur: { code: e.code, message, ...(details ? { details } : {}) } }, e.statut);
}

/** Corps JSON (objet) d'une requête, limité à LIMITES.corpsMaxOctets. */
export async function lireCorps(request) {
  if (request.method === "GET" || request.method === "HEAD") return {};
  const annonce = Number(request.headers.get("content-length") || 0);
  if (annonce > LIMITES.corpsMaxOctets) throw new ErreurApi("trop_volumineux", "Requête trop volumineuse");
  const texte = await request.text();
  if (new TextEncoder().encode(texte).length > LIMITES.corpsMaxOctets) throw new ErreurApi("trop_volumineux", "Requête trop volumineuse");
  if (!texte) return {};
  let corps;
  try { corps = JSON.parse(texte); } catch { throw new ErreurApi("requete_invalide", "JSON invalide"); }
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) throw new ErreurApi("requete_invalide", "Objet JSON attendu");
  return corps;
}
