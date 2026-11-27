// Session du joueur : cookie `evj_session` (jeton aléatoire de 32 octets), la base n'en garde que le SHA-256.
// Contrat : lireCompte renvoie { id, email, pseudo, role, reglages } ou null ; jamais d'exception pour un cookie absent ou périmé.
import { LIMITES } from "../../site/commun/contrat.js";

export const COOKIE_SESSION = "evj_session";
const JOUR = 86_400_000;
const DUREE = LIMITES.sessionJours * JOUR;

const hex = (octets) => [...new Uint8Array(octets)].map((o) => o.toString(16).padStart(2, "0")).join("");

export async function sha256(texte) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte)));
}

/** Identifiant aléatoire (hexadécimal) : `aleatoire(12)` → 24 caractères. */
export function aleatoire(octets = 16) {
  return hex(crypto.getRandomValues(new Uint8Array(octets)));
}

function base64url(octets) {
  return btoa(String.fromCharCode(...octets)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Jeton de session porté par le cookie de la requête, ou null. */
export function jetonDe(request) {
  const cookies = request.headers.get("cookie") || "";
  for (const morceau of cookies.split(";")) {
    const [nom, ...reste] = morceau.trim().split("=");
    if (nom === COOKIE_SESSION) {
      const v = reste.join("=");
      return /^[A-Za-z0-9_-]{43}$/.test(v) ? v : null;
    }
  }
  return null;
}

export function cookieSession(jeton) {
  return `${COOKIE_SESSION}=${jeton}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${DUREE / 1000}`;
}
export const COOKIE_EFFACE = `${COOKIE_SESSION}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;

/** Ouvre une session pour ce compte ; renvoie l'en-tête Set-Cookie. */
export async function ouvrirSession(env, compteId, request, maintenant = Date.now()) {
  const jeton = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const appareil = (request.headers.get("user-agent") || "").slice(0, 160) || null;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE compte_id = ?1 AND expire_le <= ?2").bind(compteId, maintenant),
    env.DB.prepare("INSERT INTO sessions (jeton_hash, compte_id, cree_le, expire_le, appareil) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(await sha256(jeton), compteId, maintenant, maintenant + DUREE, appareil),
  ]);
  return cookieSession(jeton);
}

/** Ferme la session de cette requête (les autres appareils restent connectés). */
export async function fermerSession(request, env) {
  const jeton = jetonDe(request);
  if (jeton && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE jeton_hash = ?1").bind(await sha256(jeton)).run();
}

function lireReglages(texte) {
  try { const r = JSON.parse(texte || "{}"); return r && typeof r === "object" && !Array.isArray(r) ? r : {}; } catch { return {}; }
}

export function formeCompte(ligne) {
  return { id: ligne.id, email: ligne.email, pseudo: ligne.pseudo ?? null, role: ligne.role, reglages: lireReglages(ligne.reglages) };
}

/** @returns {Promise<null | { id: string, email: string, pseudo: string | null, role: "joueur" | "hote" | "admin", reglages: object }>} */
export async function lireCompte(request, env, maintenant = Date.now()) {
  const jeton = jetonDe(request);
  if (!jeton || !env?.DB) return null;
  const ligne = await env.DB.prepare(
    `SELECT c.id, c.email, c.pseudo, c.role, c.reglages, c.vu_le FROM sessions s JOIN comptes c ON c.id = s.compte_id
     WHERE s.jeton_hash = ?1 AND s.expire_le > ?2`
  ).bind(await sha256(jeton), maintenant).first();
  if (!ligne) return null;
  if (!ligne.vu_le || ligne.vu_le < maintenant - JOUR) {
    await env.DB.prepare("UPDATE comptes SET vu_le = ?2 WHERE id = ?1").bind(ligne.id, maintenant).run();
  }
  return formeCompte(ligne);
}
