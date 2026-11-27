// Moteur de jeu : fonctions pures, testables sous Node sans Cloudflare (jeu/docs/contrats.md).
export { creerEtat } from "./etat.js";
export { agir, noterReponse, lireMessages, quitter } from "./actions.js";
export { avancerTour, noterRecit, entrerDansLeTour } from "./tours.js";
export { vueJoueur, journalJoueur } from "./vue.js";
export { reveler, tousOntVote, cloturer, POINTS } from "./revelation.js";
export { contextePersonnage, contexteRecit, contexteJugement, contexteRevelation } from "./contextes.js";
export { ErreurJeu, PSEUDO_PARTI } from "./commun.js";
export { echeance, tourReel, prochaineHeure } from "./temps.js";
