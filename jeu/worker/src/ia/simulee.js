// IA simulée (lot C) : déterministe, sans réseau. Sert aux tests et de repli quand aucun fournisseur n'est disponible.
// Elle ne lit que la demande structurée ({ type, contexte, question }) et reste dans son rôle : alibi tenu, aveu
// seulement quand le moteur a décidé que le personnage cède.
import { cedes } from "./garde.js";
import { cedeMaintenant } from "./prompts.js";

const jetons = (t) => Math.ceil(String(t || "").length / 3.5);
const tourner = (liste, n) => (liste.length ? liste[n % liste.length] : null);

function personnage(contexte, question) {
  const p = contexte.personnage || {};
  const s = p.secours || {};
  const n = (contexte.memoire || []).length;
  if (cedeMaintenant(contexte)) {
    const aveu = cedes(contexte).find((x) => x.cedeSi?.indice === contexte.indiceMontre.id);
    return s.indices?.[contexte.indiceMontre.id] || aveu?.aveu || aveu?.texte;
  }
  if (contexte.indiceMontre) return s.indices?.[contexte.indiceMontre.id] || tourner(s.esquive || [], n) || "Ça ne me dit rien.";
  const secret = (p.cache || []).find((x) => !(contexte.cede || []).includes(x.id) && x.mensonge);
  const q = String(question || "").toLowerCase();
  if (secret && /(o[uù] |alibi|étiez|etiez|faisiez|vu|quand|heure)/.test(q) && n % 2 === 0) return secret.mensonge;
  const sait = p.sait || [];
  return tourner([...sait, ...(s.defaut || [])], n) || secret?.mensonge || "Je n'ai rien à ajouter.";
}

function juger(contexte) {
  const b = contexte.bareme ?? 5;
  if (contexte.type === "objectif") return JSON.stringify({ note: 0, commentaire: "Objectif non évalué." });
  const v = contexte.vote;
  if (!v) return JSON.stringify({ note: 0, commentaire: "Pas de vote." });
  const note = Math.min(b, (v.juste ? 2 : 0) + citations(contexte));
  return JSON.stringify({ note, commentaire: `${citations(contexte)} indice(s) cité(s).` });
}

/** Nombre d'indices du joueur cités dans sa justification (mots significatifs de leur nom). */
export function citations(contexte) {
  const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const j = norm(contexte.vote?.justification);
  return (contexte.indices || []).filter((i) => norm(i.nom).split(/[^a-z0-9]+/).some((m) => m.length >= 5 && j.includes(m))).length;
}

export function genererSimule({ systeme = "", messages = [], demande = {} }) {
  const { type, contexte = {}, question } = demande;
  let texte;
  if (type === "personnage") texte = personnage(contexte, question);
  else if (type === "recit") texte = (contexte.faits || []).join(" ") || "La nuit passe sans bruit.";
  else if (type === "revelation") texte = `${(contexte.faits || []).join(" ")} Merci d'avoir mené l'enquête !`.trim();
  else if (type === "jugement") texte = juger(contexte);
  else texte = "…";
  return { texte, jetonsEntree: jetons(systeme + messages.map((m) => m.content).join(" ")), jetonsSortie: jetons(texte) };
}
