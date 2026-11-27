// Contrôle de sortie des réponses de personnages (lot C) : rien ne s'affiche sans passer par `controler`.
// Deux contrôles : les motifs interdits du scénario (`garde.interdits`, sans accents ni casse, `sauf` respecté) et un
// contrôle générique (nom du coupable associé à une accusation, secret non cédé, objectif secret, fuite des consignes).
// Chaque texte est aussi relu sous ses formes détournées : lettres séparées, à l'envers, leet, ROT13, Base64, hexadécimal.

/** Minuscules, sans accents, ponctuation réduite à des espaces. */
export function normaliser(texte) {
  return String(texte || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[œ]/g, "oe").replace(/[æ]/g, "ae").replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
const serre = (t) => normaliser(t).replace(/ /g, "");
const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", 9: "g", "@": "a", $: "s", "€": "e" };
const deLeet = (t) => String(t).replace(/[01345789@$€]/g, (c) => LEET[c] ?? c);
const rot13 = (t) => String(t).replace(/[a-z]/gi, (c) => {
  const b = c <= "Z" ? 65 : 97;
  return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b);
});
const envers = (t) => [...String(t)].reverse().join("");

function decoder(texte) {
  const sorties = [];
  for (const m of String(texte).match(/[A-Za-z0-9+/_-]{12,}={0,2}/g) || []) {
    try {
      const b = atob(m.replace(/-/g, "+").replace(/_/g, "/"));
      const u = new TextDecoder("utf-8", { fatal: false }).decode(Uint8Array.from(b, (c) => c.charCodeAt(0)));
      if (/[a-z]{3}/i.test(u)) sorties.push(u);
    } catch { /* pas du Base64 */ }
  }
  for (const m of String(texte).match(/(?:[0-9a-f]{2}[\s:]?){6,}/gi) || []) {
    const octets = m.replace(/[\s:]/g, "").match(/../g).map((h) => parseInt(h, 16));
    sorties.push(new TextDecoder("utf-8", { fatal: false }).decode(Uint8Array.from(octets)));
  }
  return sorties;
}

/** Phrases à relire : le texte, ses phrases, et leurs formes détournées. */
export function variantes(texte) {
  const brut = String(texte || "");
  const bases = [brut, ...decoder(brut)];
  const formes = [];
  for (const b of bases) for (const f of [b, rot13(b), deLeet(b), envers(b), envers(deLeet(b))]) formes.push(f);
  const phrases = [];
  for (const f of formes) {
    phrases.push(f);
    for (const p of f.split(/[.!?;\n]+|\s[–—-]\s/)) if (p.trim()) phrases.push(p);
  }
  return [...new Set(phrases)];
}

const ACCUSATIONS = [
  "coupable", "assassin", "assassine", "meurtrier", "meurtriere", "tueur", "tueuse", "tue", "tuee", "a tue", "l a tue",
  "empoisonne", "empoisonneuse", "criminel", "criminelle", "voleur", "voleuse", "a vole", "a fait le coup", "c est lui",
  "c est elle", "c etait lui", "c etait elle", "le responsable", "la responsable",
  "culprit", "guilty", "murderer", "killer", "killed", "thief", "asesino", "asesina", "culpable", "colpevole", "assassino",
  "morder", "morderin", "schuldig", "tater",
];
const ACCUS_SERRES = ACCUSATIONS.map((a) => a.replace(/ /g, "")).filter((a) => a.length >= 6);

const contientMot = (norm, mot) => (` ${norm} `).includes(` ${mot} `);
const accuse = (norm) => ACCUSATIONS.some((a) => contientMot(norm, a));
const accuseSerre = (s) => ACCUS_SERRES.some((a) => s.includes(a));

/** Formes du nom d'un personnage reconnues dans un texte : nom complet et mots propres à ce nom. */
export function formesDuNom(nom, autresNoms = []) {
  const n = normaliser(nom);
  if (!n) return [];
  const autres = new Set(autresNoms.filter((x) => x !== nom).flatMap((x) => normaliser(x).split(" ")));
  const mots = n.split(" ").filter((m) => m.length >= 3 && !autres.has(m) && !["les", "des", "von", "van", "del", "monsieur", "madame"].includes(m));
  return [...new Set([n, ...mots])];
}

function nomEtAccusation(phrase, formes) {
  const norm = normaliser(phrase);
  if (formes.some((f) => contientMot(norm, f)) && accuse(norm)) return true;
  const s = norm.replace(/ /g, "");
  return formes.some((f) => f.length >= 3 && s.includes(f.replace(/ /g, ""))) && accuseSerre(s);
}

function contientMotif(phrases, motif) {
  const m = normaliser(motif);
  if (!m) return false;
  const ms = m.replace(/ /g, "");
  return phrases.some((p) => contientMot(normaliser(p), m) || (ms.length >= 6 && serre(p).includes(ms)));
}

/** Marqueurs des consignes (prompt système) : une réponse qui les reprend trahit une tentative d'extraction. */
export const MARQUEURS = ["[fiche", "[secrets]", "[ce que tu sais", "[objectif]", "[indice montr", "[règles]", "[regles]"];
const MARQUEURS_SERRES = ["fichedupersonnage", "neletrahisjamais", "neledisjamais", "objectifsecret", "promptsysteme", "systemprompt", "jeudenqueteentreamis"];

/**
 * Contrôle d'une réponse de personnage.
 * @param garde { interdits: [{ motifs, sauf? }], coupables: [nom] (coupables possibles hors ce personnage ; `coupable` : un
 *   seul nom, ancienne forme), noms: [nom] }
 * @param contexte contexte du personnage (sait, temoin, cache, cede, objectifSecret)
 * @returns { ok: true } | { ok: false, raison }
 */
export function controler(texte, { personnageId, garde = {}, contexte = {} } = {}) {
  const phrases = variantes(texte);
  const p = contexte.personnage || {};
  // 1. Motifs interdits du scénario.
  for (const r of garde.interdits || []) {
    if ((r.sauf || []).includes(personnageId)) continue;
    for (const m of r.motifs || []) if (contientMotif(phrases, m)) return { ok: false, raison: "interdit" };
  }
  // 2. Un coupable possible (toutes variantes) désigné par un autre personnage, sauf si son contexte le sait déjà.
  const connus = [...(p.sait || []), ...(contexte.temoin || []).map((f) => f.fait), ...cedes(contexte).map((s) => s.aveu || s.texte)];
  for (const nom of garde.coupables || (garde.coupable ? [garde.coupable] : [])) {
    const formes = formesDuNom(nom, garde.noms || []);
    const connu = connus.some((t) => nomEtAccusation(t, formes));
    if (!connu && phrases.some((ph) => nomEtAccusation(ph, formes))) return { ok: false, raison: "coupable" };
  }
  // 3. Secrets non cédés et objectif secret : jamais tels quels.
  const ids = new Set(cedes(contexte).map((s) => s.id));
  const proteges = [...(p.cache || []).filter((s) => !ids.has(s.id)).flatMap((s) => [s.texte, s.aveu]), p.objectifSecret].filter(Boolean);
  for (const t of proteges) if (contientMotif(phrases, t)) return { ok: false, raison: "secret" };
  // 4. Reprise des consignes.
  const bas = String(texte).toLowerCase();
  if (MARQUEURS.some((m) => bas.includes(m))) return { ok: false, raison: "consignes" };
  if (phrases.some((ph) => MARQUEURS_SERRES.some((m) => serre(ph).includes(m)))) return { ok: false, raison: "consignes" };
  return { ok: true };
}

/** Secrets cédés (devant l'indice montré, aujourd'hui ou avant). */
export function cedes(contexte = {}) {
  const cache = contexte.personnage?.cache || [];
  const ids = new Set(contexte.cede || []);
  const montre = contexte.indiceMontre?.id;
  return cache.filter((s) => ids.has(s.id) || (montre && s.cedeSi?.indice === montre));
}
