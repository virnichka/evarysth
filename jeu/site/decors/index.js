// Illustrations des pièces, par scénario (`plan.scenario`) : image `/decors/<scenario>/<lieu>.webp` (16:10, ~960 × 600)
// et zone de chaque élément recalée sur l'image (en % de la vue, comme `zone` du scénario).
// Une pièce sans illustration, ou un élément sans zone ici, garde le dessin et les zones du scénario.
const DECORS = {
  "manoir-grevin": {
    hall: {
      "hall-portemanteau": { x: 14, y: 8, l: 15, h: 70 },
      "hall-console": { x: 43, y: 4, l: 30, h: 66 },
      "hall-tapis": { x: 31, y: 71, l: 68, h: 22 },
    },
    bureau: {
      "bureau-secretaire": { x: 27, y: 31, l: 47, h: 58 },
      "bureau-coffre": { x: 75, y: 9, l: 20, h: 32 },
      "bureau-corbeille": { x: 10, y: 65, l: 14, h: 26 },
    },
    cuisine: {
      "cuisine-fourneau": { x: 7, y: 22, l: 31, h: 66 },
      "cuisine-buffet": { x: 68, y: 8, l: 28, h: 77 },
      "cuisine-table": { x: 39, y: 60, l: 28, h: 32 },
    },
    salon: {
      "salon-canape": { x: 3, y: 48, l: 45, h: 38 },
      "salon-gueridon": { x: 49, y: 36, l: 11, h: 44 },
      "salon-piano": { x: 62, y: 32, l: 35, h: 56 },
    },
    "chambre-amis": {
      "chambre-valise": { x: 10, y: 61, l: 23, h: 27 },
      "chambre-armoire": { x: 55, y: 7, l: 22, h: 55 },
      "chambre-chevet": { x: 77, y: 38, l: 9, h: 24 },
    },
    bibliotheque: {
      "biblio-rayonnages": { x: 5, y: 2, l: 32, h: 82 },
      "biblio-cheminee": { x: 41, y: 30, l: 31, h: 57 },
      "biblio-fauteuil": { x: 72, y: 52, l: 25, h: 40 },
    },
    serre: {
      "serre-etabli": { x: 2, y: 24, l: 54, h: 56 },
      "serre-pots": { x: 66, y: 60, l: 33, h: 33 },
      "serre-porte": { x: 79, y: 3, l: 18, h: 56 },
    },
  },
};

/** Lieu prêt à afficher : `illustration` (chemin de l'image) et zones recalées, ou le lieu inchangé. */
export function illustrer(lieu, scenario) {
  const zones = lieu && DECORS[scenario]?.[lieu.id];
  if (!zones) return lieu;
  return { ...lieu, illustration: `/decors/${scenario}/${lieu.id}.webp`, elements: (lieu.elements || []).map((e) => (zones[e.id] ? { ...e, zone: zones[e.id] } : e)) };
}

/** Pour les contrôles : scénarios et pièces illustrés. */
export const decors = () => DECORS;
