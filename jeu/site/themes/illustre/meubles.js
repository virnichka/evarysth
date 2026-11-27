// Meubles du thème illustré, dessinés par `type` d'élément : vue de dessus (plan) et vue de face (pièce).
// Chaque dessin reçoit la boîte (largeur l, hauteur h) en unités locales ; couleurs par classes CSS (theme.css).
import { s } from "../../app/dom.js";

const r = (x, y, l, h, cls, rx = 0) => s("rect", { x, y, width: Math.max(l, 0.1), height: Math.max(h, 0.1), rx, class: cls });
const c = (cx, cy, rayon, cls) => s("circle", { cx, cy, r: Math.max(rayon, 0.1), class: cls });
const e = (cx, cy, rx, ry, cls) => s("ellipse", { cx, cy, rx, ry, class: cls });
const p = (d, cls) => s("path", { d, class: cls });
const l = (x1, y1, x2, y2, cls = "trait") => s("line", { x1, y1, x2, y2, class: cls });

// --- Vue de dessus ------------------------------------------------------------------------------------------------
const DESSUS = {
  cheminee: (L, H) => [r(0, 0, L, H, "pierre", 1), r(L * 0.2, 0, L * 0.6, H * 0.55, "atre"), e(L / 2, H * 0.3, L * 0.16, H * 0.18, "flamme-plan")],
  rayonnages: (L, H) => { const v = L > H; const n = 6; return [r(0, 0, L, H, "bois-fonce", 1), ...Array.from({ length: n }, (_, i) => v ? r((L / n) * i + 1, H * 0.15, L / n - 2, H * 0.7, i % 2 ? "livre-a" : "livre-b") : r(L * 0.15, (H / n) * i + 1, L * 0.7, H / n - 2, i % 2 ? "livre-a" : "livre-b"))]; },
  fauteuil: (L, H) => [r(0, 0, L, H, "tissu", L * 0.25), r(L * 0.18, H * 0.25, L * 0.64, H * 0.6, "tissu-clair", L * 0.15)],
  canape: (L, H) => [r(0, 0, L, H, "tissu", H * 0.3), ...[0, 1, 2].map((i) => r(L * 0.08 + i * L * 0.29, H * 0.3, L * 0.26, H * 0.55, "tissu-clair", H * 0.15))],
  secretaire: (L, H) => [r(0, 0, L, H, "bois", 1), r(L * 0.1, H * 0.15, L * 0.8, H * 0.5, "cuir"), r(L * 0.6, H * 0.25, L * 0.18, H * 0.25, "papier-plan")],
  console: (L, H) => [r(0, 0, L, H, "bois", 1), c(L * 0.2, H / 2, Math.min(L, H) * 0.22, "laiton")],
  buffet: (L, H) => [r(0, 0, L, H, "bois", 1), l(L / 3, 0, L / 3, H), l((2 * L) / 3, 0, (2 * L) / 3, H)],
  table: (L, H) => [r(0, 0, L, H, "bois", 2), ...[0.2, 0.5, 0.8].flatMap((f) => [c(L * f, -2, 2.2, "bois-fonce"), c(L * f, H + 2, 2.2, "bois-fonce")])],
  etabli: (L, H) => [r(0, 0, L, H, "bois-clair", 1), r(L * 0.1, H * 0.2, L * 0.25, H * 0.25, "metal"), c(L * 0.7, H * 0.5, Math.min(L, H) * 0.2, "terre")],
  coffre: (L, H) => [r(0, 0, L, H, "metal-fonce", 1), c(L / 2, H / 2, Math.min(L, H) * 0.25, "laiton")],
  corbeille: (L, H) => [c(L / 2, H / 2, Math.min(L, H) / 2, "osier"), c(L / 2, H / 2, Math.min(L, H) * 0.32, "ombre-douce")],
  valise: (L, H) => [r(0, 0, L, H, "cuir", 2), r(L * 0.35, -1.5, L * 0.3, 3, "cuir-fonce", 1), l(0, H / 2, L, H / 2)],
  chevet: (L, H) => [r(0, 0, L, H, "bois", 1), c(L / 2, H / 2, Math.min(L, H) * 0.2, "cire"), c(L / 2, H / 2, Math.min(L, H) * 0.09, "flamme-plan")],
  armoire: (L, H) => [r(0, 0, L, H, "bois-fonce", 1), l(L / 2, 0, L / 2, H)],
  gueridon: (L, H) => [c(L / 2, H / 2, Math.min(L, H) / 2, "bois"), c(L * 0.6, H * 0.45, Math.min(L, H) * 0.15, "porcelaine")],
  piano: (L, H) => [p(`M0 0H${L}V${H * 0.55}C${L} ${H} ${L * 0.45} ${H} ${L * 0.35} ${H * 0.7}C${L * 0.25} ${H * 0.5} 0 ${H * 0.6} 0 ${H * 0.4}Z`, "laque"), r(0, 0, L, H * 0.12, "touches")],
  portemanteau: (L, H) => { const m = Math.min(L, H) / 2; return [c(L / 2, H / 2, m, "bois-fonce"), c(L / 2, H / 2, m * 0.4, "bois"), ...[0, 1, 2, 3].map((i) => l(L / 2, H / 2, L / 2 + Math.cos(i * 1.57) * m, H / 2 + Math.sin(i * 1.57) * m))]; },
  tapis: (L, H) => [r(0, 0, L, H, "tapis", 1), r(L * 0.08, H * 0.12, L * 0.84, H * 0.76, "tapis-motif", 1)],
  fourneau: (L, H) => [r(0, 0, L, H, "fonte", 1), ...[0.3, 0.7].flatMap((x) => [0.33, 0.7].map((y) => c(L * x, H * y, Math.min(L, H) * 0.14, "fonte-feu")))],
  pots: (L, H) => [0.2, 0.5, 0.8].flatMap((x, i) => [c(L * x, H * (i % 2 ? 0.35 : 0.65), Math.min(L, H) * 0.22, "terre-cuite"), c(L * x, H * (i % 2 ? 0.35 : 0.65), Math.min(L, H) * 0.16, "feuillage")]),
  porte: (L, H) => [p(`M0 ${H}V0A${L} ${H} 0 0 1 ${L} ${H}`, "porte-ouverte")],
};

// --- Vue de face (illustration de la pièce, boîte en unités de la scène) ----------------------------------------
const FACE = {
  cheminee: (L, H) => [r(0, H * 0.12, L, H * 0.88, "pierre"), r(-L * 0.05, 0, L * 1.1, H * 0.14, "pierre-claire", 1), p(`M${L * 0.2} ${H}V${H * 0.5}Q${L / 2} ${H * 0.3} ${L * 0.8} ${H * 0.5}V${H}Z`, "atre"), e(L / 2, H * 0.85, L * 0.12, H * 0.16, "flamme"), e(L / 2, H * 0.89, L * 0.06, H * 0.08, "flamme-coeur")],
  rayonnages: (L, H) => { const n = 4; const out = [r(0, 0, L, H, "bois-fonce")]; for (let i = 0; i < n; i += 1) { const y = (H / n) * i; out.push(r(L * 0.05, y + 2, L * 0.9, H / n - 3, "fond-sombre")); for (let k = 0; k < 7; k += 1) out.push(r(L * 0.07 + k * L * 0.125, y + 3 + (k % 3), L * 0.1, H / n - 5 - (k % 3), ["livre-a", "livre-b", "livre-c"][k % 3])); } return out; },
  fauteuil: (L, H) => [r(L * 0.1, 0, L * 0.8, H * 0.7, "tissu", 5), r(0, H * 0.35, L * 0.2, H * 0.5, "tissu", 3), r(L * 0.8, H * 0.35, L * 0.2, H * 0.5, "tissu", 3), r(L * 0.15, H * 0.55, L * 0.7, H * 0.25, "tissu-clair", 2), r(L * 0.12, H * 0.85, L * 0.06, H * 0.15, "bois-fonce"), r(L * 0.82, H * 0.85, L * 0.06, H * 0.15, "bois-fonce")],
  canape: (L, H) => [r(0, 0, L, H * 0.65, "tissu", 5), r(-L * 0.02, H * 0.35, L * 0.12, H * 0.5, "tissu", 3), r(L * 0.9, H * 0.35, L * 0.12, H * 0.5, "tissu", 3), r(L * 0.1, H * 0.5, L * 0.8, H * 0.3, "tissu-clair", 2), r(L * 0.08, H * 0.82, L * 0.04, H * 0.18, "bois-fonce"), r(L * 0.88, H * 0.82, L * 0.04, H * 0.18, "bois-fonce")],
  secretaire: (L, H) => [r(0, H * 0.35, L, H * 0.12, "bois-clair"), r(L * 0.05, 0, L * 0.9, H * 0.36, "bois"), r(L * 0.15, H * 0.08, L * 0.3, H * 0.2, "bois-fonce"), r(L * 0.55, H * 0.08, L * 0.3, H * 0.2, "bois-fonce"), r(L * 0.05, H * 0.47, L * 0.08, H * 0.53, "bois"), r(L * 0.87, H * 0.47, L * 0.08, H * 0.53, "bois"), r(L * 0.6, H * 0.25, L * 0.2, H * 0.1, "papier-plan")],
  console: (L, H) => [r(0, 0, L, H * 0.2, "bois"), r(L * 0.05, H * 0.2, L * 0.06, H * 0.8, "bois-fonce"), r(L * 0.89, H * 0.2, L * 0.06, H * 0.8, "bois-fonce"), r(L * 0.12, -H * 0.5, L * 0.08, H * 0.5, "laiton"), e(L * 0.16, -H * 0.55, L * 0.03, H * 0.1, "flamme")],
  buffet: (L, H) => [r(0, 0, L, H, "bois"), r(L * 0.05, H * 0.08, L * 0.42, H * 0.84, "bois-fonce", 2), r(L * 0.53, H * 0.08, L * 0.42, H * 0.84, "bois-fonce", 2), ...[0.15, 0.3, 0.7, 0.85].map((x) => r(L * x, -H * 0.22, L * 0.08, H * 0.22, "verre"))],
  table: (L, H) => [r(0, 0, L, H * 0.15, "bois"), r(L * 0.06, H * 0.15, L * 0.05, H * 0.85, "bois-fonce"), r(L * 0.89, H * 0.15, L * 0.05, H * 0.85, "bois-fonce"), r(L * 0.3, -H * 0.15, L * 0.2, H * 0.15, "porcelaine", 2), c(L * 0.7, -H * 0.08, H * 0.08, "fruit")],
  etabli: (L, H) => [r(0, 0, L, H * 0.18, "bois-clair"), r(L * 0.04, H * 0.18, L * 0.06, H * 0.82, "bois"), r(L * 0.9, H * 0.18, L * 0.06, H * 0.82, "bois"), r(L * 0.1, H * 0.6, L * 0.8, H * 0.08, "bois"), r(L * 0.15, -H * 0.2, L * 0.18, H * 0.2, "terre-cuite"), p(`M${L * 0.6} 0l${L * 0.05} -${H * 0.3}l${L * 0.04} ${H * 0.3}`, "metal")],
  coffre: (L, H) => [r(0, 0, L, H, "metal-fonce", 2), r(L * 0.1, H * 0.1, L * 0.8, H * 0.8, "metal", 1), c(L * 0.5, H * 0.5, Math.min(L, H) * 0.18, "laiton"), l(L * 0.5, H * 0.5, L * 0.5, H * 0.38, "trait-clair")],
  corbeille: (L, H) => [p(`M0 0H${L}L${L * 0.85} ${H}H${L * 0.15}Z`, "osier"), l(L * 0.08, H * 0.3, L * 0.92, H * 0.3), l(L * 0.12, H * 0.65, L * 0.88, H * 0.65), p(`M${L * 0.3} 0q${L * 0.1} -${H * 0.25} ${L * 0.25} -${H * 0.05}`, "papier-plan")],
  valise: (L, H) => [r(0, H * 0.15, L, H * 0.85, "cuir", 3), p(`M${L * 0.35} ${H * 0.15}V0H${L * 0.65}V${H * 0.15}`, "trait-epais"), r(L * 0.2, H * 0.15, L * 0.06, H * 0.85, "cuir-fonce"), r(L * 0.74, H * 0.15, L * 0.06, H * 0.85, "cuir-fonce")],
  chevet: (L, H) => [r(0, H * 0.3, L, H * 0.7, "bois"), r(L * 0.1, H * 0.45, L * 0.8, H * 0.2, "bois-fonce", 1), r(L * 0.42, 0, L * 0.16, H * 0.3, "cire"), e(L * 0.5, -H * 0.05, L * 0.06, H * 0.08, "flamme")],
  armoire: (L, H) => [r(0, 0, L, H, "bois-fonce"), r(-L * 0.05, 0, L * 1.1, H * 0.06, "bois"), r(L * 0.08, H * 0.1, L * 0.38, H * 0.84, "bois", 2), r(L * 0.54, H * 0.1, L * 0.38, H * 0.84, "bois", 2), c(L * 0.44, H * 0.5, 0.8, "laiton"), c(L * 0.56, H * 0.5, 0.8, "laiton")],
  gueridon: (L, H) => [e(L / 2, H * 0.1, L / 2, H * 0.1, "bois"), r(L * 0.45, H * 0.15, L * 0.1, H * 0.7, "bois-fonce"), p(`M${L * 0.2} ${H}Q${L / 2} ${H * 0.75} ${L * 0.8} ${H}`, "trait-epais"), r(L * 0.55, -H * 0.18, L * 0.18, H * 0.2, "porcelaine", 1)],
  piano: (L, H) => [r(0, 0, L, H * 0.75, "laque", 2), r(L * 0.06, H * 0.42, L * 0.88, H * 0.12, "touches"), r(L * 0.08, H * 0.75, L * 0.06, H * 0.25, "laque"), r(L * 0.86, H * 0.75, L * 0.06, H * 0.25, "laque"), r(L * 0.35, H * 0.1, L * 0.3, H * 0.2, "papier-plan")],
  portemanteau: (L, H) => [r(L * 0.46, H * 0.05, L * 0.08, H * 0.92, "bois-fonce"), p(`M${L * 0.2} ${H}L${L / 2} ${H * 0.85}L${L * 0.8} ${H}`, "trait-epais"), p(`M${L * 0.25} ${H * 0.2}Q${L * 0.15} ${H * 0.55} ${L * 0.3} ${H * 0.6}L${L * 0.45} ${H * 0.15}Z`, "tissu"), e(L * 0.62, H * 0.12, L * 0.22, H * 0.04, "feutre"), r(L * 0.52, H * 0.03, L * 0.2, H * 0.08, "feutre", 2)],
  tapis: (L, H) => [p(`M${L * 0.12} 0H${L * 0.88}L${L} ${H}H0Z`, "tapis"), p(`M${L * 0.2} ${H * 0.15}H${L * 0.8}L${L * 0.88} ${H * 0.85}H${L * 0.12}Z`, "tapis-motif")],
  fourneau: (L, H) => [r(0, H * 0.15, L, H * 0.85, "fonte", 2), r(-L * 0.03, H * 0.1, L * 1.06, H * 0.08, "metal"), r(L * 0.1, H * 0.35, L * 0.35, H * 0.4, "fonte-feu", 2), r(L * 0.55, H * 0.35, L * 0.35, H * 0.4, "metal-fonce", 2), r(L * 0.6, -H * 0.15, L * 0.25, H * 0.25, "cuivre", 2)],
  pots: (L, H) => [0.15, 0.45, 0.75].flatMap((x, i) => [p(`M${L * x} ${H * 0.55}h${L * 0.2}l-${L * 0.03} ${H * 0.45}h-${L * 0.14}z`, "terre-cuite"), e(L * (x + 0.1), H * (0.45 - i * 0.05), L * 0.13, H * (0.2 + i * 0.05), "feuillage")]),
  porte: (L, H) => [r(0, 0, L, H, "bois-fonce", 1), r(L * 0.12, H * 0.06, L * 0.76, H * 0.4, "vitre"), l(L / 2, H * 0.06, L / 2, H * 0.46, "trait-clair"), r(L * 0.12, H * 0.52, L * 0.76, H * 0.4, "bois", 1), c(L * 0.8, H * 0.5, 1, "laiton")],
};
const DEFAUT_DESSUS = (L, H) => [r(0, 0, L, H, "bois", 2)];
const DEFAUT_FACE = (L, H) => [r(0, 0, L, H, "bois", 2), r(L * 0.1, H * 0.1, L * 0.8, H * 0.3, "bois-fonce", 1)];

/** Groupe SVG du meuble `type`, posé dans la boîte (x, y, l, h). */
export function meuble(type, x, y, L, H, vue = "dessus") {
  const dessin = (vue === "face" ? FACE : DESSUS)[type] || (vue === "face" ? DEFAUT_FACE : DEFAUT_DESSUS);
  return s("g", { class: `meuble meuble-${type}`, transform: `translate(${x.toFixed(2)} ${y.toFixed(2)})` }, dessin(L, H));
}

export const typesDessines = () => Object.keys(DESSUS);
