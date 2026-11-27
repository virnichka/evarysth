// Construction du DOM sans innerHTML : tout texte (API, joueurs) devient un nœud texte.
const SVG = "http://www.w3.org/2000/svg";
const natif = globalThis.Element?.prototype.append;
// Les éléments créés ici ignorent null / false / "" dans append() (rendu conditionnel sans texte « null »).
const proteger = (el) => { el.append = (...e) => ajouter(el, e); return el; };

function remplir(el, attrs, enfants) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k === "class") el.setAttribute("class", Array.isArray(v) ? v.filter(Boolean).join(" ") : v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  ajouter(el, enfants);
  return proteger(el);
}

export function ajouter(el, enfants) {
  for (const e of [enfants].flat(Infinity)) {
    if (e == null || e === false || e === "") continue;
    natif.call(el, e instanceof Node ? e : document.createTextNode(String(e)));
  }
  return el;
}

/** h("button", { class: "btn", onclick }, "Texte", …) */
export const h = (tag, attrs, ...enfants) => remplir(document.createElement(tag), attrs, enfants);
/** s("rect", { x, y }) : élément SVG */
export const s = (tag, attrs, ...enfants) => remplir(document.createElementNS(SVG, tag), attrs, enfants);

export const vider = (el) => { el.replaceChildren(); return proteger(el); };
export const $ = (sel, racine = document) => racine.querySelector(sel);

export const mouvementReduit = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Rend un élément SVG activable au clavier comme un bouton. */
export function boutonSvg(el, etiquette, action) {
  el.setAttribute("role", "button");
  el.setAttribute("tabindex", "0");
  el.setAttribute("aria-label", etiquette);
  el.addEventListener("click", action);
  el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); action(e); } });
  return el;
}

export const initiales = (nom) => String(nom || "?").replace(/^(M\.|Mme|Mlle)\s+/, "").split(/[\s-]+/).filter(Boolean).slice(0, 2).map((m) => m[0].toUpperCase()).join("");

const fmt = (o) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", ...o });
export function quand(ms) {
  if (!ms) return "";
  const d = new Date(ms), auj = new Date();
  const jour = fmt({ dateStyle: "short" }).format(d) === fmt({ dateStyle: "short" }).format(auj) ? "aujourd'hui" : fmt({ weekday: "long", day: "numeric", month: "long" }).format(d);
  return `${jour} à ${fmt({ hour: "2-digit", minute: "2-digit" }).format(d).replace(":", " h ")}`;
}

/** Échéance courte pour les bandeaux : « ce soir 20 h », « sam. 28 nov., 20 h ». */
export function quandCourt(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const heure = fmt({ hour: "numeric", minute: "2-digit" }).format(d).replace(":00", " h").replace(":", " h ");
  const meme = fmt({ dateStyle: "short" }).format(d) === fmt({ dateStyle: "short" }).format(new Date());
  return meme ? `aujourd'hui ${heure}` : `${fmt({ weekday: "short", day: "numeric", month: "short" }).format(d)}, ${heure}`;
}
