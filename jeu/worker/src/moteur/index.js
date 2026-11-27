// Moteur de jeu : fonctions pures, testables sous Node sans Cloudflare (jeu/docs/contrats.md).
// Chaque fonction de partie reçoit le scénario projeté sur le tirage de la partie (`etat.tirage`) : un scénario écrit
// lui est projeté au passage (idempotent, mis en cache).
import { projeter } from "./verites.js";
import * as actions from "./actions.js";
import * as tours from "./tours.js";
import * as vue from "./vue.js";
import * as rev from "./revelation.js";
import * as ctx from "./contextes.js";

const projete = (f) => (etat, scenario, ...r) => f(etat, projeter(scenario, etat.tirage), ...r);

export { creerEtat } from "./etat.js";
export const agir = projete(actions.agir), noterReponse = projete(actions.noterReponse);
export { lireMessages, quitter } from "./actions.js";
export const avancerTour = projete(tours.avancerTour), entrerDansLeTour = projete(tours.entrerDansLeTour);
export { noterRecit } from "./tours.js";
export const vueJoueur = projete(vue.vueJoueur);
export { journalJoueur } from "./vue.js";
export const reveler = projete(rev.reveler);
export { tousOntVote, cloturer, POINTS } from "./revelation.js";
export const contextePersonnage = projete(ctx.contextePersonnage), contexteRecit = projete(ctx.contexteRecit);
export const contexteJugement = projete(ctx.contexteJugement), contexteRevelation = projete(ctx.contexteRevelation);
export { ErreurJeu, PSEUDO_PARTI } from "./commun.js";
export { echeance, tourReel, prochaineHeure } from "./temps.js";
export { projeter, tirage, combinaisons, crimesDe, crimesTires } from "./verites.js";
