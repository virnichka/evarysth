// Révélation : coupable, votes, chronologie, récapitulatifs (qui a parlé à qui, jamais le contenu), titres et scores.
import { index, nomDe, nomLieu, pseudoDe, joueurDuPersonnage } from "./commun.js";

export const POINTS = Object.freeze({ bonCoupable: 3, objectif: 2, parJoueurTrompe: 2, noteMax: 5 });

/** Début de la finale : plus d'action ni de vote pendant que la révélation s'écrit. */
export function cloturer(etat) {
  if (etat.etat !== "en_cours" || etat.revelation) return false;
  etat.phase = "cloture";
  return true;
}

export const tousOntVote = (etat) => {
  const actifs = etat.ordre.filter((c) => !etat.joueurs[c].parti);
  return actifs.length > 0 && actifs.every((c) => etat.votes[c]);
};

/**
 * @param extras { commentaire?: string, notes?: { compteId: 0..5 }, objectifs?: { compteId: bool } } (écrits par l'IA)
 */
export function reveler(etat, scenario, extras = {}) {
  const ix = index(scenario);
  const v = scenario.verite;
  const notes = extras.notes || {};
  const coupableJ = joueurDuPersonnage(etat, v.coupable);
  const note = (c) => Math.max(0, Math.min(POINTS.noteMax, Math.round(Number(notes[c]) || 0)));

  const votes = etat.ordre.filter((c) => etat.votes[c]).map((c) => {
    const x = etat.votes[c];
    return { compteId: c, pseudo: pseudoDe(etat.joueurs[c]), coupable: x.coupable, justification: x.justification, juste: x.coupable === v.coupable, note: note(c) };
  });
  const trompes = votes.filter((x) => x.compteId !== coupableJ?.compteId && !x.juste);
  const autresVotants = votes.filter((x) => x.compteId !== coupableJ?.compteId);

  const scores = etat.ordre.map((c) => {
    const vote = votes.find((x) => x.compteId === c);
    const estCoupable = coupableJ?.compteId === c;
    const objectif = estCoupable ? autresVotants.length > 0 && trompes.length * 2 >= autresVotants.length : !!extras.objectifs?.[c];
    const detail = {
      bonCoupable: !estCoupable && vote?.juste ? POINTS.bonCoupable : 0,
      justification: vote ? vote.note : 0,
      objectif: objectif ? POINTS.objectif : 0,
      trompes: estCoupable ? trompes.length * POINTS.parJoueurTrompe : 0,
    };
    return { compteId: c, total: Object.values(detail).reduce((a, b) => a + b, 0), detail };
  });

  const titres = [];
  const vraisTrouves = (c) => etat.joueurs[c].indices.filter((i) => ix.indices.get(i.id)?.vrai).length;
  const limiers = votes.filter((x) => x.juste && x.compteId !== coupableJ?.compteId)
    .sort((a, b) => b.note - a.note || vraisTrouves(b.compteId) - vraisTrouves(a.compteId) || etat.votes[a.compteId].le - etat.votes[b.compteId].le);
  if (limiers.length) titres.push({ id: "fin-limier", nom: "Fin limier", compteId: limiers[0].compteId });
  if (coupableJ && trompes.length) titres.push({ id: "meilleur-menteur", nom: "Meilleur menteur", compteId: coupableJ.compteId });
  const recus = new Map();
  for (const x of trompes) {
    const accuse = joueurDuPersonnage(etat, x.coupable);
    if (accuse && accuse.compteId !== x.compteId) recus.set(accuse.compteId, (recus.get(accuse.compteId) || 0) + 1);
  }
  const piste = [...recus.entries()].sort((a, b) => b[1] - a[1] || etat.ordre.indexOf(a[0]) - etat.ordre.indexOf(b[0]))[0];
  if (piste) titres.push({ id: "fausse-piste", nom: "Plus belle fausse piste", compteId: piste[0] });

  const recaps = etat.ordre.map((c) => {
    const j = etat.joueurs[c];
    const echanges = new Set();
    for (const m of etat.messages) {
      if (m.de === c) echanges.add(m.a);
      if (m.a === c) echanges.add(m.de);
    }
    return {
      compteId: c, pseudo: pseudoDe(j), personnage: j.personnage,
      actions: j.historique.map((h) => ({ ...h })),
      indices: j.indices.map((i) => ({ id: i.id, nom: ix.indices.get(i.id)?.nom ?? i.id })),
      echanges: etat.ordre.filter((x) => echanges.has(x)),
    };
  });

  return {
    coupable: { id: v.coupable, nom: nomDe(scenario, v.coupable), compteId: coupableJ?.compteId ?? null, mobile: v.mobile ?? null, modeOperatoire: v.modeOperatoire ?? null },
    votes,
    commentaire: extras.commentaire || "",
    chronologie: (v.chronologie || []).map((f) => ({ heure: f.heure, lieu: f.lieu, nomLieu: nomLieu(scenario, f.lieu), personnage: f.personnage, fait: f.fait })),
    recaps,
    titres,
    scores,
  };
}
