// Vue d'une pièce en pointer-cliquer : illustration de face, éléments touchables aux `zone` (en % de la vue).
import { h, s } from "../../app/dom.js";
import { meuble } from "./meubles.js";
import { solDe } from "./plan.js";

const LV = 160, HV = 100, HORIZON = 56;

function fond(lieu, ambiance, id) {
  const sol = solDe(lieu);
  const defs = s("defs", {},
    s("pattern", { id: `${id}-papier`, width: 12, height: 100, patternUnits: "userSpaceOnUse" }, s("rect", { width: 12, height: 100, class: "papier-peint" }), s("rect", { x: 5.5, width: 1, height: 100, class: "papier-peint-raie" })),
    s("pattern", { id: `${id}-vitres`, width: 20, height: 20, patternUnits: "userSpaceOnUse" }, s("rect", { width: 20, height: 20, class: "ciel" }), s("path", { d: "M0 0H20V20", class: "croisillon" })),
    s("pattern", { id: `${id}-sol`, width: 16, height: 6, patternUnits: "userSpaceOnUse" },
      s("rect", { width: 16, height: 6, class: `scene-sol-${sol}` }), s("path", { d: sol === "parquet" ? "M0 0H16M7 0V6" : "M0 0H16M0 0V6M8 0V6", class: "scene-joint" })),
    s("linearGradient", { id: `${id}-pen`, x1: 0, y1: 0, x2: 0, y2: 1 }, s("stop", { offset: 0, class: "penombre-a" }), s("stop", { offset: 1, class: "penombre-b" })),
  );
  const mur = sol === "dalles" ? `url(#${id}-vitres)` : `url(#${id}-papier)`;
  const fenetre = sol === "dalles" ? [] : [
    s("rect", { x: 66, y: 8, width: 28, height: 30, rx: 1, class: "cadre-fenetre" }),
    s("rect", { x: 68, y: 10, width: 24, height: 26, class: "ciel" }),
    ambiance === "nuit" ? s("circle", { cx: 86, cy: 16, r: 3, class: "lune" }) : s("circle", { cx: 74, cy: 15, r: 3.2, class: "soleil" }),
    s("path", { d: "M80 10V36M68 23H92", class: "croisillon" }),
    s("path", { d: "M64 6q4 18 2 34h-4V6zM96 6q-4 18-2 34h4V6z", class: "rideau" }),
  ];
  return [defs,
    s("rect", { width: LV, height: HORIZON, fill: mur }),
    s("rect", { y: HORIZON - 10, width: LV, height: 10, class: sol === "dalles" ? "muret" : "lambris" }),
    ...fenetre,
    s("path", { d: `M0 ${HORIZON}H${LV}V${HV}H0Z`, fill: `url(#${id}-sol)` }),
    s("path", { d: `M0 ${HORIZON}H${LV}`, class: "plinthe" }),
    s("rect", { width: LV, height: HV, fill: `url(#${id}-pen)`, class: "penombre" }),
  ];
}

let compteur = 0;

/**
 * Scène d'une pièce. `surElement(element, bouton)` est appelé au toucher d'un élément.
 * Renvoie { scene, lampe(zone) → arrêter() }.
 */
export function scenePiece(lieu, { ambiance = "jour", surElement } = {}) {
  const id = `sc${++compteur}`;
  const svg = s("svg", { viewBox: `0 0 ${LV} ${HV}`, preserveAspectRatio: "none", class: ["scene-dessin", `ambiance-${ambiance}`], role: "img", "aria-label": `Illustration : ${lieu.nom}` },
    fond(lieu, ambiance, id),
    [...(lieu.elements || [])].sort((a, b) => (a.type === "tapis" ? -1 : 0) - (b.type === "tapis" ? -1 : 0)).map((e) => {
      const m = meuble(e.type, (e.zone.x * LV) / 100, (e.zone.y * HV) / 100, (e.zone.l * LV) / 100, (e.zone.h * HV) / 100, "face");
      if (e.fouille) m.classList.add("fouille");
      return m;
    }),
    s("rect", { width: LV, height: HV, class: "voile-scene" }));
  // Illustration du scénario (lieu.illustration) : remplace le dessin ; en cas d'échec de chargement, le dessin revient.
  const image = lieu.illustration ? h("img", { class: "scene-image", src: lieu.illustration, alt: "", decoding: "async", onerror: (ev) => ev.currentTarget.replaceWith(svg) }) : null;
  const zones = h("div", { class: "scene-zones" }, (lieu.elements || []).map((e) =>
    h("button", {
      type: "button", class: ["zone-element", e.fouille && "fouille"], "data-element": e.id,
      style: { left: `${e.zone.x}%`, top: `${e.zone.y}%`, width: `${e.zone.l}%`, height: `${e.zone.h}%` },
      "aria-label": `${e.nom}${e.fouille ? " (déjà fouillé)" : " : examiner"}`,
      onclick: (ev) => surElement?.(e, ev.currentTarget),
    }, h("span", { class: "zone-nom" }, e.nom))));
  const voileLampe = h("div", { class: "lampe", "aria-hidden": "true" });
  const scene = h("div", { class: ["scene", `ambiance-${ambiance}`, image && "illustree"], role: image ? "img" : null, "aria-label": image ? `Illustration : ${lieu.nom}` : null }, image || svg, voileLampe, zones);
  return {
    scene,
    lampe(zone) {
      scene.style.setProperty("--lx", `${zone.x + zone.l / 2}%`);
      scene.style.setProperty("--ly", `${zone.y + zone.h / 2}%`);
      scene.classList.add("fouille-en-cours");
      return () => scene.classList.remove("fouille-en-cours");
    },
  };
}
