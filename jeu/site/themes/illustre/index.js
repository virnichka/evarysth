// Thème « illustré » : manoir à la bougie, papier, cuivre, lie-de-vin, vert sombre.
// Interface d'un thème (un futur thème pixel art fournit les mêmes exports dans son propre dossier) :
//   dessinerPlan(plan, options) → SVG · scenePiece(lieu, options) → { scene, lampe } · portrait(perso, options) → SVG
//   teinte(perso) → couleur · ambiance(partie) → "jour" | "soir" | "nuit" · feuilleDeStyle : chemin de la CSS du thème.
export { dessinerPlan, oublierPositions } from "./plan.js";
export { scenePiece } from "./piece.js";
export { portrait, teinte } from "./portraits.js";

export const id = "illustre";
export const feuilleDeStyle = "/themes/illustre/theme.css";

/** Jour au premier tour, soir ensuite, nuit au dernier tour (vote) et à la révélation. */
export function ambiance(partie) {
  if (!partie) return "jour";
  if (partie.phase === "vote" || partie.phase === "revelation" || partie.tour >= partie.nbTours) return "nuit";
  return partie.tour <= Math.max(1, Math.floor(partie.nbTours / 3)) ? "jour" : "soir";
}
