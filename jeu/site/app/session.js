// Compte connecté et préférences locales (thème). Le cookie de session est HttpOnly : on demande /api/moi.
import { get, patch, DEMO } from "./api.js";

let compte; // undefined = pas encore chargé, null = non connecté
export let serviceOuvert = true; // false tant que l'API des comptes répond 501

export async function chargerCompte(forcer = false) {
  if (compte !== undefined && !forcer) return compte;
  try { compte = (await get("/api/moi")).compte; serviceOuvert = true; }
  catch (e) { compte = null; if (e.bientot) serviceOuvert = false; else if (e.statut !== 401) throw e; }
  return compte;
}
export const compteActuel = () => compte ?? null;
export const definirCompte = (c) => { compte = c; };

const CLE_THEME = "jeu.theme";
const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } };

export const lirePreference = (k, defaut = null) => lire(`jeu.${k}`) ?? defaut;
export const ecrirePreference = (k, v) => ecrire(`jeu.${k}`, v);

/** Thème d'affichage : "auto" (système), "clair" ou "sombre". */
export function appliquerAffichage(valeur = lire(CLE_THEME) || compte?.reglages?.affichage || "auto") {
  const html = document.documentElement;
  if (valeur === "clair") html.dataset.theme = "light";
  else if (valeur === "sombre") html.dataset.theme = "dark";
  else delete html.dataset.theme;
  return valeur;
}
export async function choisirAffichage(valeur) {
  ecrire(CLE_THEME, valeur);
  appliquerAffichage(valeur);
  if (compte) compte = (await patch("/api/moi", { reglages: { ...compte.reglages, affichage: valeur } })).compte;
}
export const affichageActuel = () => lire(CLE_THEME) || compte?.reglages?.affichage || "auto";
export { DEMO };
