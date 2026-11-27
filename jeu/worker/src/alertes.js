// Lot F — journal, réglages d'alertes, désinscription, e-mail quotidien (appelé par le moteur après le récit).
export const routes = {};

/**
 * Appelé par le Durable Object après chaque tour (et une fois à la révélation, `recits` vide).
 * @param partie { id, titre, etat, phase, tour, nbTours, prochainTourLe, joueurs: [ { compteId, pseudo, parti } ] }
 * @param recits [ { compteId, pseudo, tour, texte } ] (récit du tour écoulé, par joueur)
 */
export async function apresTour(_env, _partie, _recits) {}
