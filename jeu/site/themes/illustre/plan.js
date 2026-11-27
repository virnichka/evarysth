// Plan du manoir vu de dessus, dessiné en SVG à partir des rectangles `plan` des lieux (unités de grille).
import { s, boutonSvg, mouvementReduit, initiales } from "../../app/dom.js";
import { meuble } from "./meubles.js";
import { teinte } from "./portraits.js";

const U = 40; // pixels SVG par unité de grille
const MUR = 5;
const MARGE = 10;
let compteur = 0;
const dernieres = new Map(); // positions des pions au dernier dessin (animation des déplacements)

/** Sol d'un lieu, d'après son identifiant ou son nom (le thème seul connaît ces correspondances). */
export function solDe(lieu) {
  const t = `${lieu.id} ${lieu.nom}`.toLowerCase();
  if (/serre|jardin|terrasse|véranda/.test(t)) return "dalles";
  if (/cuisine|office|cellier|buanderie/.test(t)) return "tomettes";
  if (/hall|vestibule|entr[ée]e|galerie/.test(t)) return "damier";
  return "parquet";
}

function motifs(id) {
  const m = (nom, l, h, ...enfants) => s("pattern", { id: `${id}-${nom}`, width: l, height: h, patternUnits: "userSpaceOnUse" }, enfants);
  const r = (x, y, l, h, cls) => s("rect", { x, y, width: l, height: h, class: cls });
  return s("defs", {},
    m("parquet", 48, 12, r(0, 0, 48, 12, "sol-parquet"), r(0, 0, 48, 0.8, "joint"), r(30, 0, 0.8, 12, "joint"), r(0, 6, 48, 0.8, "joint"), r(12, 6, 0.8, 6, "joint"), r(0, 0, 0.8, 6, "joint")),
    m("damier", 20, 20, r(0, 0, 20, 20, "sol-damier-a"), r(0, 0, 10, 10, "sol-damier-b"), r(10, 10, 10, 10, "sol-damier-b")),
    m("tomettes", 14, 14, r(0, 0, 14, 14, "joint"), r(0.7, 0.7, 12.6, 12.6, "sol-tomette")),
    m("dalles", 26, 26, r(0, 0, 26, 26, "joint-clair"), r(1, 1, 24, 11, "sol-dalle"), r(1, 14, 11, 11, "sol-dalle"), r(14, 14, 11, 11, "sol-dalle-b")),
    s("radialGradient", { id: `${id}-lumiere` }, s("stop", { offset: "0", class: "lumiere-c" }), s("stop", { offset: "1", class: "lumiere-b" })),
    s("radialGradient", { id: `${id}-trou` }, s("stop", { offset: "0", "stop-color": "#000" }), s("stop", { offset: ".55", "stop-color": "#000" }), s("stop", { offset: "1", "stop-color": "#fff" })),
  );
}

/** Portes : milieu du mur commun entre deux pièces liées (si elles se touchent). */
export function portes(lieux) {
  const res = [];
  const parId = new Map(lieux.map((l) => [l.id, l]));
  for (const a of lieux) for (const idB of a.liaisons || []) {
    const b = parId.get(idB);
    if (!b || a.id > b.id) continue;
    const A = a.plan, B = b.plan;
    if (A.x + A.l === B.x || B.x + B.l === A.x) {
      const y1 = Math.max(A.y, B.y), y2 = Math.min(A.y + A.h, B.y + B.h);
      if (y2 > y1) res.push({ a: a.id, b: b.id, x: A.x + A.l === B.x ? B.x : A.x, y: (y1 + y2) / 2, vertical: true });
    } else if (A.y + A.h === B.y || B.y + B.h === A.y) {
      const x1 = Math.max(A.x, B.x), x2 = Math.min(A.x + A.l, B.x + B.l);
      if (x2 > x1) res.push({ a: a.id, b: b.id, x: (x1 + x2) / 2, y: A.y + A.h === B.y ? B.y : A.y, vertical: false });
    }
  }
  return res;
}

function cadenas(x, y) {
  return s("g", { class: "cadenas", transform: `translate(${x} ${y})` },
    s("path", { d: "M-4 -1v-3a4 4 0 0 1 8 0v3", class: "cadenas-anse" }), s("rect", { x: -6, y: -1, width: 12, height: 9, rx: 1.5, class: "cadenas-corps" }));
}

/**
 * Dessine le plan. `pions` : [{ id, nom, lieu, joueur, portrait, moi }] ; `ici` : lieu du joueur (lumière) ;
 * `ambiance` : jour | soir | nuit ; `surLieu(lieu)` rend les pièces activables.
 */
export function dessinerPlan(plan, { pions = [], ici = null, ambiance = "jour", surLieu = null, etiquette = "Plan du manoir", cle = "plan" } = {}) {
  const id = `pl${++compteur}`;
  const W = plan.l * U + MARGE * 2, H = plan.h * U + MARGE * 2;
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: ["plan", `ambiance-${ambiance}`], role: "group", "aria-label": etiquette });
  svg.append(motifs(id));
  const monde = s("g", { transform: `translate(${MARGE} ${MARGE})` });
  svg.append(monde);
  const rect = (l) => ({ x: l.plan.x * U, y: l.plan.y * U, w: l.plan.l * U, h: l.plan.h * U });

  // Fond (terrain autour) et sols.
  monde.append(s("rect", { x: -MARGE, y: -MARGE, width: W, height: H, class: "terrain" }));
  for (const l of plan.lieux) {
    const R = rect(l);
    const g = s("g", { class: ["piece", `sol-${solDe(l)}`, l.explore ? "exploree" : "inexploree", l.id === ici && "ici"], "data-lieu": l.id });
    g.append(s("rect", { x: R.x, y: R.y, width: R.w, height: R.h, fill: `url(#${id}-${solDe(l)})`, class: "sol" }));
    for (const el of [...(l.elements || [])].sort((a, b) => (a.type === "tapis" ? -1 : b.type === "tapis" ? 1 : 0))) {
      const pad = 8, z = el.zone;
      const mw = Math.max(10, Math.min(((R.w - 2 * pad) * z.l) / 100, R.w * 0.55));
      const mh = Math.max(8, Math.min(((R.h - 2 * pad) * z.h) / 100, R.h * 0.55));
      const mx = R.x + pad + ((R.w - 2 * pad) * z.x) / 100, my = R.y + pad + ((R.h - 2 * pad) * z.y) / 100;
      const m = meuble(el.type, Math.min(mx, R.x + R.w - pad - mw), Math.min(my, R.y + R.h - pad - mh), mw, mh, "dessus");
      if (el.fouille) m.classList.add("fouille");
      g.append(m);
    }
    if (!l.explore) g.append(s("rect", { x: R.x, y: R.y, width: R.w, height: R.h, class: "ombre-piece" }), s("text", { x: R.x + R.w / 2, y: R.y + R.h / 2 + 10, class: "inconnu", "text-anchor": "middle" }, "?"));
    monde.append(g);
  }

  // Murs, puis portes découpées dans les murs.
  const murs = s("g", { class: "murs" });
  for (const l of plan.lieux) { const R = rect(l); murs.append(s("rect", { x: R.x, y: R.y, width: R.w, height: R.h, class: "mur" })); }
  monde.append(murs);
  const parId = new Map(plan.lieux.map((l) => [l.id, l]));
  for (const p of portes(plan.lieux)) {
    const ferme = parId.get(p.a)?.verrouille || parId.get(p.b)?.verrouille;
    const x = p.x * U, y = p.y * U, larg = U * 0.8;
    const g = s("g", { class: ["porte", ferme && "fermee"] });
    if (p.vertical) {
      g.append(s("rect", { x: x - MUR, y: y - larg / 2, width: MUR * 2, height: larg, class: "seuil" }));
      g.append(ferme ? s("rect", { x: x - 1.5, y: y - larg / 2, width: 3, height: larg, class: "battant" }) : s("path", { d: `M${x} ${y - larg / 2}a${larg} ${larg} 0 0 1 ${larg * 0.7} ${larg * 0.7}`, class: "battant-ouvert" }));
    } else {
      g.append(s("rect", { x: x - larg / 2, y: y - MUR, width: larg, height: MUR * 2, class: "seuil" }));
      g.append(ferme ? s("rect", { x: x - larg / 2, y: y - 1.5, width: larg, height: 3, class: "battant" }) : s("path", { d: `M${x - larg / 2} ${y}a${larg} ${larg} 0 0 0 ${larg * 0.7} ${larg * 0.7}`, class: "battant-ouvert" }));
    }
    monde.append(g);
  }

  // Lumière de bougie sur la pièce du joueur ; voile d'ambiance (jour/soir/nuit) percé autour d'elle.
  const lieuIci = parId.get(ici);
  if (lieuIci) {
    const R = rect(lieuIci);
    const cx = R.x + R.w / 2, cy = R.y + R.h / 2, rayon = Math.max(R.w, R.h) * 0.75;
    monde.append(s("circle", { cx, cy, r: rayon, fill: `url(#${id}-lumiere)`, class: "halo" }));
    monde.append(s("mask", { id: `${id}-voile` }, s("rect", { x: -MARGE, y: -MARGE, width: W, height: H, fill: "#fff" }), s("circle", { cx, cy, r: rayon * 1.2, fill: `url(#${id}-trou)` })));
    monde.append(s("rect", { x: -MARGE, y: -MARGE, width: W, height: H, class: "voile", mask: `url(#${id}-voile)` }));
  } else monde.append(s("rect", { x: -MARGE, y: -MARGE, width: W, height: H, class: "voile" }));

  // Étiquettes et zones activables.
  for (const l of plan.lieux) {
    const R = rect(l);
    const g = s("g", { class: ["etiquette-piece", l.id === ici && "ici"] });
    const largeur = Math.min(R.w - 10, l.nom.length * 6.6 + 14);
    g.append(s("rect", { x: R.x + 5, y: R.y + 5, width: largeur, height: 16, rx: 3, class: "cartouche" }));
    g.append(s("text", { x: R.x + 12, y: R.y + 16.5, class: "nom-piece" }, l.nom));
    if (l.verrouille) g.append(cadenas(R.x + R.w - 14, R.y + 12));
    monde.append(g);
    if (surLieu) {
      const etat = l.id === ici ? "vous êtes ici" : l.verrouille ? "fermée à clé" : l.explore ? "explorée" : "inexplorée";
      const zone = s("rect", { x: R.x + 2, y: R.y + 2, width: R.w - 4, height: R.h - 4, rx: 4, class: "zone-piece" });
      boutonSvg(zone, `${l.nom}, ${etat}`, () => surLieu(l));
      monde.append(zone);
    }
  }

  // Pions (joueurs : disque plein ; personnages de l'IA : disque clair cerclé de leur teinte).
  const parLieu = new Map();
  for (const p of pions) { if (!parId.has(p.lieu)) continue; if (!parLieu.has(p.lieu)) parLieu.set(p.lieu, []); parLieu.get(p.lieu).push(p); }
  const couche = s("g", { class: "pions", "aria-hidden": "true" });
  const positions = new Map();
  for (const [lieuId, liste] of parLieu) {
    const R = rect(parId.get(lieuId));
    const parRang = Math.max(1, Math.floor((R.w - 12) / (U * 0.82)));
    liste.sort((a, b) => (b.moi ? 1 : 0) - (a.moi ? 1 : 0));
    liste.forEach((p, i) => {
      const x = R.x + 12 + U * 0.38 + (i % parRang) * U * 0.82;
      const y = R.y + R.h - 10 - U * 0.38 - Math.floor(i / parRang) * U * 0.82;
      positions.set(p.id, { x, y });
      const coul = teinte(p);
      const g = s("g", { class: ["pion", p.joueur ? "joueur" : "pnj", p.moi && "moi"], style: { transform: `translate(${x}px, ${y}px)` }, "data-pion": p.id });
      if (p.moi) g.append(s("circle", { r: U * 0.42, class: "pion-anneau" }));
      g.append(s("circle", { r: U * 0.32, fill: p.joueur || p.moi ? coul : "var(--pion-pnj)", stroke: coul, "stroke-width": p.joueur || p.moi ? 2 : 3.5, class: "pion-disque" }));
      g.append(s("text", { y: 4.5, "text-anchor": "middle", class: ["pion-texte", !(p.joueur || p.moi) && "sombre"] }, initiales(p.nom)));
      g.append(s("title", {}, p.joueur ? `${p.nom} (${p.joueur.pseudo})` : p.nom));
      couche.append(g);
    });
  }
  monde.append(couche);

  // Animation des pions qui ont changé de pièce depuis le dernier dessin.
  const avant = dernieres.get(cle);
  dernieres.set(cle, positions);
  if (avant && !mouvementReduit()) {
    requestAnimationFrame(() => {
      for (const g of couche.querySelectorAll("[data-pion]")) {
        const a = avant.get(g.dataset.pion), b = positions.get(g.dataset.pion);
        if (!a || (Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1)) continue;
        g.animate([{ transform: `translate(${a.x}px, ${a.y}px)` }, { transform: `translate(${(a.x + b.x) / 2}px, ${(a.y + b.y) / 2 - 14}px)`, offset: 0.5 }, { transform: `translate(${b.x}px, ${b.y}px)` }], { duration: 700, easing: "cubic-bezier(.3,.7,.3,1)" });
      }
    });
  }
  return svg;
}

/** Oublie les positions mémorisées (ex. : rejouer une chronologie depuis le début). */
export const oublierPositions = (cle) => dernieres.delete(cle);
