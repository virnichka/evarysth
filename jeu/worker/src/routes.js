// Routeur de l'API. Chaque module déclare ses routes (`export const routes = { "GET /api/…": gestionnaire }`) ;
// toute route du contrat (site/commun/contrat.js, ROUTES) sans gestionnaire répond 501 « non_implemente ».
import { ROUTES } from "../../site/commun/contrat.js";
import { json, erreur, lireCorps, ErreurApi } from "./http.js";
import { lireCompte } from "./session.js";
import * as sante from "./sante.js";
import * as comptes from "./comptes.js";
import * as parties from "./parties.js";
import * as jeu from "./jeu.js";
import * as ia from "./ia/routes.js";
import * as alertes from "./alertes.js";
import * as essai from "./test.js";

export const MODULES = { sante, comptes, parties, jeu, ia, alertes };

const NIVEAUX = { aucun: 0, compte: 1, hote: 2, admin: 3 };
const NIVEAU_ROLE = { joueur: 1, hote: 2, admin: 3 };

function compiler(p) {
  const noms = [];
  const re = new RegExp("^" + p.replace(/:([a-z]+)/g, (_, n) => (noms.push(n), "([^/]+)")) + "/?$");
  return { re, noms };
}

const TABLE = ROUTES.map((r) => {
  const cle = `${r.m} ${r.p}`;
  let gestionnaire = null;
  for (const mod of Object.values(MODULES)) if (mod.routes?.[cle]) gestionnaire = mod.routes[cle];
  return { ...r, ...compiler(r.p), gestionnaire };
});

/** Vérifie qu'aucun module ne déclare de route absente du contrat (utilisé par les tests). */
export function routesHorsContrat() {
  const contrat = new Set(ROUTES.map((r) => `${r.m} ${r.p}`));
  return Object.entries(MODULES).flatMap(([nom, mod]) => Object.keys(mod.routes || {}).filter((c) => !contrat.has(c)).map((c) => `${nom}: ${c}`));
}

function memeOrigine(request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origine = request.headers.get("origin");
  if (!origine) return true;
  try { return new URL(origine).host === new URL(request.url).host; } catch { return false; }
}

export async function traiter(request, env, ctx) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return erreur("introuvable", "Adresse inconnue");
  const methode = request.method === "HEAD" ? "GET" : request.method;
  if (methode !== "GET" && !memeOrigine(request)) return erreur("interdit", "Origine refusée");
  if (url.pathname === "/api/test/avancer") {
    if (!essai.actif(env)) return erreur("introuvable", "Adresse inconnue");
    try { return await essai.avancer(request, env); } catch (e) { console.error("test/avancer", e?.stack || e); return erreur("erreur_serveur", "Erreur interne"); }
  }

  let trouvee = null, params = {}, autreMethode = false;
  for (const r of TABLE) {
    const m = r.re.exec(url.pathname);
    if (!m) continue;
    if (r.m !== methode) { autreMethode = true; continue; }
    trouvee = r;
    try {
      r.noms.forEach((n, i) => (params[n] = decodeURIComponent(m[i + 1])));
    } catch {
      return erreur("requete_invalide", "Adresse mal encodée");
    }
    if (Object.values(params).some((v) => v.includes("/"))) return erreur("requete_invalide", "Adresse mal encodée");
    break;
  }
  if (!trouvee) return autreMethode ? erreur("methode", "Méthode non permise") : erreur("introuvable", "Adresse inconnue");
  if (!trouvee.gestionnaire) return erreur("non_implemente", `Pas encore disponible (lot ${trouvee.lot})`);

  try {
    let compte = null;
    if (trouvee.acces !== "aucun") {
      compte = await lireCompte(request, env);
      if (!compte) return erreur("non_connecte", "Connexion nécessaire");
      if ((NIVEAU_ROLE[compte.role] || 0) < NIVEAUX[trouvee.acces]) return erreur("interdit", "Accès réservé");
    } else {
      compte = await lireCompte(request, env);
    }
    const corps = await lireCorps(request);
    const res = await trouvee.gestionnaire({ request, env, ctx, url, params, compte, corps });
    return res instanceof Response ? res : json(res ?? {}, res === undefined ? 204 : 200);
  } catch (e) {
    if (e instanceof ErreurApi) return erreur(e.code, e.message, e.details);
    console.error("erreur API", request.method, url.pathname, e?.stack || e);
    return erreur("erreur_serveur", "Erreur interne");
  }
}
