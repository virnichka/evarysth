// Route de test `POST /api/test/avancer` : n'existe que si env.MODE_TEST === "1" (banc local de jeu/outils/e2e.mjs) ;
// absente du contrat et de wrangler.toml, elle répond 404 en production. Elle joue le rôle de l'horloge : la partie
// avance comme si son échéance était atteinte.
//   { partie }               : un tour de cette partie (même appel au Durable Object que la tâche planifiée) ;
//   { partie, ronde: true }  : la tâche planifiée elle-même (rondeDesTours), datée de l'échéance de la partie.
import { json, erreur } from "./http.js";
import { rondeDesTours } from "./cron.js";

export const actif = (env) => env?.MODE_TEST === "1";

export async function avancer(request, env) {
  if (request.method !== "POST") return erreur("methode", "Méthode non permise");
  let corps = {};
  try { corps = await request.json(); } catch { /* corps vide */ }
  const id = typeof corps?.partie === "string" ? corps.partie : "";
  const ligne = id && (await env.DB.prepare("SELECT etat, prochain_tour_le FROM parties WHERE id = ?1").bind(id).first());
  if (!ligne) return erreur("introuvable", "Partie inconnue");
  if (ligne.etat !== "en_cours" || ligne.prochain_tour_le == null) return json({ etat: ligne.etat, prochainTourLe: null });
  const quand = ligne.prochain_tour_le;
  if (corps.ronde) await rondeDesTours(env, quand);
  else {
    const prochain = await env.PARTIE.get(env.PARTIE.idFromName(id)).avancer(quand);
    await env.DB.prepare("UPDATE parties SET prochain_tour_le = ?2 WHERE id = ?1 AND etat = 'en_cours'").bind(id, prochain ?? null).run();
  }
  const apres = await env.DB.prepare("SELECT etat, prochain_tour_le FROM parties WHERE id = ?1").bind(id).first();
  return json({ etat: apres.etat, prochainTourLe: apres.prochain_tour_le });
}
