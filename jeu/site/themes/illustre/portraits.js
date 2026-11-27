// Portraits SVG générés à partir de `portrait.teinte` et des mots de `portrait.traits` (sans image externe).
import { s } from "../../app/dom.js";

const PEAUX = ["#f1d3b6", "#e6bf98", "#d2a07a", "#a8714f", "#7d5038"];

export function hachage(texte) {
  let x = 2166136261;
  for (const ch of String(texte)) x = Math.imul(x ^ ch.codePointAt(0), 16777619) >>> 0;
  return x;
}

/** Teinte d'un personnage : celle du décor, sinon une teinte stable tirée de son identifiant. */
export function teinte(perso) {
  if (/^#[0-9a-f]{6}$/i.test(perso?.portrait?.teinte || "")) return perso.portrait.teinte;
  const t = ["#2f5e4a", "#3a6ea5", "#7a4b9a", "#b0602a", "#7b2335", "#5b5f66", "#8a5a3c"];
  return t[hachage(perso?.id || "?") % t.length];
}

function assombrir(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * f));
  return `rgb(${c.join(",")})`;
}

/** Portrait (viewBox 64 × 64). `etiquette` : texte alternatif ; null = décoratif. */
export function portrait(perso, { taille = 56, etiquette } = {}) {
  const traits = (perso?.portrait?.traits || "").toLowerCase();
  const a = (motif) => new RegExp(motif).test(traits);
  const fond = teinte(perso);
  const habit = assombrir(fond, 0.55);
  const peau = PEAUX[hachage(perso?.id) % 3];
  const age = a("âgé|blanc|vieil");
  const cheveux = age ? "#d9d6cf" : ["#2b1d14", "#5a3a22", "#8b5a2b", "#1f1f24"][hachage(`${perso?.id}c`) % 4];
  const femme = a("femme|élégante|ronde|chignon|carré|perles|bonnet");
  const el = [];
  el.push(s("circle", { cx: 32, cy: 32, r: 32, fill: fond }));
  el.push(s("circle", { cx: 32, cy: 32, r: 30, fill: "none", stroke: "rgba(255,255,255,.25)", "stroke-width": 1 }));
  // buste
  el.push(s("path", { d: a("ronde") ? "M6 64C8 46 20 41 32 41s24 5 26 23Z" : "M10 64C12 47 21 42 32 42s20 5 22 22Z", fill: habit }));
  if (a("livrée")) el.push(s("path", { d: "M26 42l6 10 6-10", fill: "#f4efe6" }), ...[50, 56, 62].map((y) => s("circle", { cx: 32, cy: y, r: 1.2, fill: "#d4a24c" })));
  if (a("tablier")) el.push(s("path", { d: "M22 50h20v14H22z", fill: "#f4efe6" }));
  if (a("foulard")) el.push(s("path", { d: "M23 42q9 7 18 0l-3 8q-6 3-12 0z", fill: "#c9a24a" }));
  if (a("nœud|noeud")) el.push(s("path", { d: "M26 45l6 3-6 3zM38 45l-6 3 6 3z", fill: "#7b2335" }));
  // cou et tête
  el.push(s("rect", { x: 28, y: 35, width: 8, height: 8, fill: peau }));
  if (a("chignon")) el.push(s("circle", { cx: 32, cy: 10, r: 6, fill: cheveux }));
  if (femme && !a("chignon|bonnet")) el.push(s("path", { d: "M17 28q0-17 15-17t15 17v10q-3 2-5 0V27H22v11q-2 2-5 0z", fill: cheveux }));
  el.push(s("ellipse", { cx: 32, cy: 26, rx: 10, ry: 12, fill: peau }));
  // chevelure
  if (a("bonnet")) el.push(s("path", { d: "M19 23q2-13 13-13t13 13q-13-4-26 0z", fill: "#f4efe6" }), s("path", { d: "M19 23q13-4 26 0", stroke: "#d9cbb6", "stroke-width": 1.5, fill: "none" }));
  else if (a("gominé")) el.push(s("path", { d: "M21 22q1-10 11-10q10 0 11 9q-6-5-14-3q-5 1-8 4z", fill: cheveux }));
  else if (age && !femme) el.push(s("path", { d: "M21 24q0-7 4-9M43 24q0-7-4-9", stroke: cheveux, "stroke-width": 3, fill: "none" }));
  else if (a("chignon")) el.push(s("path", { d: "M21 23q1-11 11-11t11 11q-6-6-11-6t-11 6z", fill: cheveux }));
  else if (femme) el.push(s("path", { d: "M21 24q0-11 11-11t11 11q-5-5-11-5t-11 5z", fill: cheveux }));
  else el.push(s("path", { d: "M21 23q0-10 11-10t11 10q-3-3-11-3t-11 3z", fill: cheveux }));
  if (a("favoris")) el.push(s("path", { d: "M22 25v8q2 3 4 2M42 25v8q-2 3-4 2", stroke: cheveux, "stroke-width": 3, fill: "none" }));
  // visage
  el.push(s("circle", { cx: 28, cy: 26, r: 1.2, fill: "#2b2118" }), s("circle", { cx: 36, cy: 26, r: 1.2, fill: "#2b2118" }));
  el.push(s("path", { d: "M29 32q3 2 6 0", stroke: "#7a4a3a", "stroke-width": 1.2, fill: "none", "stroke-linecap": "round" }));
  if (a("moustache")) el.push(s("path", { d: "M26 31q3-3 6-1q3-2 6 1q-3 1-6 0q-3 1-6 0z", fill: age ? "#d9d6cf" : "#3a2a1e" }));
  if (a("lorgnon")) el.push(s("circle", { cx: 36, cy: 26, r: 3.4, fill: "none", stroke: "#d4a24c", "stroke-width": 1 }), s("path", { d: "M39 27q3 6 1 12", stroke: "#d4a24c", "stroke-width": .6, fill: "none" }));
  if (a("perles")) el.push(...[24, 28, 32, 36, 40].map((x, i) => s("circle", { cx: x, cy: 44 + (i === 0 || i === 4 ? -1 : i === 2 ? 1.5 : 0.5), r: 1.5, fill: "#f6f1e7" })));
  const attrs = { viewBox: "0 0 64 64", width: taille, height: taille, class: "portrait" };
  if (etiquette) Object.assign(attrs, { role: "img", "aria-label": etiquette }); else attrs["aria-hidden"] = "true";
  return s("svg", attrs, etiquette ? s("title", {}, etiquette) : null, el);
}
