// Passage des tours : emplois du temps, événements, initiatives des personnages, remise des actions, contextes de récit.
import { tourReel, echeance } from "./temps.js";
import { index, refuser, observer, nouveauTourCourant, joueursActifs, indiceDisponible, possede } from "./commun.js";
import { contexteRecit } from "./contextes.js";

/** Applique l'entrée dans le tour `k` (tours écrits en base 5 et convertis dans ]depuis, k], plus 0 au départ). */
export function entrerDansLeTour(etat, scenario, k, { depuis }) {
  const N = etat.nbTours;
  const dansLaFenetre = (t) => { const r = tourReel(t, N); return (depuis === 0 && t === 0) || (r > depuis && r <= k); };

  // Emplois du temps des personnages de l'IA (la dernière entrée de la fenêtre l'emporte).
  for (const p of scenario.personnages) {
    const pnj = etat.pnj[p.id];
    if (!pnj) continue;
    const entrees = Object.entries(p.emploiDuTemps || {}).map(([t, l]) => [Number(t), l]).sort((a, b) => a[0] - b[0]);
    const fenetre = entrees.filter(([t]) => dansLaFenetre(t));
    if (fenetre.length) pnj.lieu = fenetre[fenetre.length - 1][1];
    else if (pnj.lieu == null && entrees.length) pnj.lieu = entrees[0][1];
    if (pnj.lieu == null) pnj.lieu = (scenario.lieux.find((l) => l.depart) || scenario.lieux[0]).id;
  }

  const entrees = {};
  for (const j of joueursActifs(etat)) {
    entrees[j.compteId] = { tour: k - 1, recit: null, evenements: [], messagesDePersonnages: [] };
  }
  const destinataires = (pour) => joueursActifs(etat).filter((j) => !pour || pour.includes(j.personnage));

  for (const ev of (scenario.evenements || []).filter((e) => dansLaFenetre(e.tour))) {
    for (const [pid, lieu] of Object.entries(ev.deplace || {})) if (etat.pnj[pid]) etat.pnj[pid].lieu = lieu;
    for (const j of destinataires(ev.pour)) {
      entrees[j.compteId].evenements.push(ev.texte);
      for (const iid of ev.revele || []) {
        const ind = index(scenario).indices.get(iid);
        if (ind && indiceDisponible(etat, { ...ind, apparition: { difficultes: ind.apparition?.difficultes } }, j) && !possede(j, iid)) {
          j.indices.push({ id: iid, origine: "evenement", tour: k, de: null });
        }
      }
    }
  }

  // Initiatives : message d'un personnage de l'IA ; avec une condition, seulement aux joueurs qui lui ont parlé.
  for (const p of scenario.personnages) {
    if (!etat.pnj[p.id]) continue;
    for (const ini of (p.initiatives || []).filter((i) => dansLaFenetre(i.tour))) {
      for (const j of joueursActifs(etat)) {
        if (ini.condition && !etat.memoires[`${p.id}|${j.compteId}`]) continue;
        entrees[j.compteId].messagesDePersonnages.push({ personnage: p.id, nom: p.nom, texte: ini.texte });
      }
    }
  }

  for (const j of joueursActifs(etat)) {
    etat.journaux[j.compteId].push(entrees[j.compteId]);
    if (k === 1) entrees[j.compteId].recit = entrees[j.compteId].evenements.join("\n\n") || null;
  }
  for (const c of etat.ordre) {
    const j = etat.joueurs[c];
    j.actions = etat.regles.actions;
    j.interrogatoire = null;
    j.tourCourant = nouveauTourCourant();
  }
  etat.tour = k;
  etat.phase = k >= N ? "vote" : "jeu";
  for (const c of etat.ordre) observer(etat, c);
  return entrees;
}

/**
 * Fin du tour courant : contextes de récit (ce que chaque personnage a vu ou appris), puis entrée dans le tour suivant.
 * Au dernier tour, ne change rien et renvoie `{ fin: true }` (la révélation est faite par `reveler`).
 * @returns {{ fin: boolean, contextes: Record<string, object> }}
 */
export function avancerTour(etat, scenario, maintenant = Date.now()) {
  if (etat.etat !== "en_cours") refuser("action_impossible", "La partie est terminée.");
  if (etat.tour >= etat.nbTours || etat.phase === "cloture") return { fin: true, contextes: {} };
  const contextes = {};
  for (const j of joueursActifs(etat)) contextes[j.compteId] = contexteRecit(etat, scenario, j.compteId);
  const precedente = etat.prochainTourLe;
  const entrees = entrerDansLeTour(etat, scenario, etat.tour + 1, { depuis: etat.tour });
  for (const [c, e] of Object.entries(entrees)) {
    if (!contextes[c]) continue;
    contextes[c].evenements = [...e.evenements];
    contextes[c].faits.push(...e.evenements);
  }
  etat.prochainTourLe = echeance(etat.reglages, precedente, maintenant);
  return { fin: false, contextes };
}

/** Range le récit écrit pour un joueur dans son journal (entrée du tour `tour`). */
export function noterRecit(etat, compteId, tour, texte) {
  const e = (etat.journaux[compteId] || []).find((x) => x.tour === tour);
  if (e) e.recit = texte;
}
