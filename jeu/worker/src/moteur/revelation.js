// Révélation, par crime : coupable, votes, chronologie ; récapitulatifs (qui a parlé à qui, jamais le contenu), titres et scores.
import { index, nomDe, nomLieu, pseudoDe, joueurDuPersonnage } from "./commun.js";
import { crimesTires, reponsesDuVote } from "./verites.js";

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
 * @param extras { commentaire?: string, notes?: { compteId: { crimeId: 0..5 } | 0..5 (premier crime) },
 *   objectifs?: { compteId: bool } } (écrits par l'IA)
 */
export function reveler(etat, scenario, extras = {}) {
  const ix = index(scenario);
  const notes = extras.notes || {};
  const crimesT = crimesTires(scenario);
  const note = (c, crime) => {
    const n = typeof notes[c] === "object" && notes[c] ? notes[c][crime] : crime === crimesT[0].id ? notes[c] : 0;
    return Math.max(0, Math.min(POINTS.noteMax, Math.round(Number(n) || 0)));
  };

  // Par crime : votes, joueurs trompés par son coupable.
  const crimes = crimesT.map((cr) => {
    const coupableJ = joueurDuPersonnage(etat, cr.coupable);
    const votes = etat.ordre.filter((c) => etat.votes[c]).map((c) => {
      const x = reponsesDuVote(scenario, etat.votes[c])[cr.id] || {};
      return { compteId: c, pseudo: pseudoDe(etat.joueurs[c]), coupable: x.coupable ?? null, justification: x.justification ?? "", juste: x.coupable === cr.coupable, note: note(c, cr.id) };
    });
    const autresVotants = votes.filter((x) => x.compteId !== coupableJ?.compteId);
    return {
      id: cr.id, nom: cr.nom, question: cr.question,
      coupable: { id: cr.coupable, nom: nomDe(scenario, cr.coupable), compteId: coupableJ?.compteId ?? null, mobile: cr.mobile ?? null, modeOperatoire: cr.modeOperatoire ?? null },
      chronologie: (cr.chronologie || []).map((f) => ({ heure: f.heure, lieu: f.lieu, nomLieu: nomLieu(scenario, f.lieu), personnage: f.personnage, fait: f.fait })),
      votes,
      _autres: autresVotants, _trompes: autresVotants.filter((x) => !x.juste),
    };
  });

  const scores = etat.ordre.map((c) => {
    const parCrime = {};
    let trompesTotal = 0, autresTotal = 0, coupableDeQuelqueChose = false;
    for (const cr of crimes) {
      const vote = cr.votes.find((x) => x.compteId === c);
      const estCoupable = cr.coupable.compteId === c;
      if (estCoupable) { coupableDeQuelqueChose = true; trompesTotal += cr._trompes.length; autresTotal += cr._autres.length; }
      parCrime[cr.id] = {
        bonCoupable: !estCoupable && vote?.juste ? POINTS.bonCoupable : 0,
        justification: vote ? vote.note : 0,
        trompes: estCoupable ? cr._trompes.length * POINTS.parJoueurTrompe : 0,
      };
    }
    const objectif = coupableDeQuelqueChose ? autresTotal > 0 && trompesTotal * 2 >= autresTotal : !!extras.objectifs?.[c];
    const somme = (k) => Object.values(parCrime).reduce((a, x) => a + x[k], 0);
    const detail = { bonCoupable: somme("bonCoupable"), justification: somme("justification"), objectif: objectif ? POINTS.objectif : 0, trompes: somme("trompes") };
    return { compteId: c, total: Object.values(detail).reduce((a, b) => a + b, 0), detail, parCrime };
  });

  const titres = [];
  const vraisTrouves = (c) => etat.joueurs[c].indices.filter((i) => ix.indices.get(i.id)?.vrai).length;
  // Fin limier : le plus de bons coupables (hors ses propres crimes), puis les meilleures justifications.
  const enquete = new Map();
  for (const cr of crimes) for (const x of cr.votes) {
    if (x.compteId === cr.coupable.compteId || !x.juste) continue;
    const e = enquete.get(x.compteId) || { justes: 0, notes: 0 };
    e.justes++; e.notes += x.note; enquete.set(x.compteId, e);
  }
  const le = (c) => etat.votes[c]?.le ?? 0;
  const limiers = [...enquete.entries()].sort((a, b) => b[1].justes - a[1].justes || b[1].notes - a[1].notes || vraisTrouves(b[0]) - vraisTrouves(a[0]) || le(a[0]) - le(b[0]));
  if (limiers.length) titres.push({ id: "fin-limier", nom: "Fin limier", compteId: limiers[0][0] });
  // Meilleur menteur : le coupable qui a trompé le plus de votants.
  const menteurs = new Map();
  for (const cr of crimes) if (cr.coupable.compteId && cr._trompes.length) menteurs.set(cr.coupable.compteId, (menteurs.get(cr.coupable.compteId) || 0) + cr._trompes.length);
  const menteur = [...menteurs.entries()].sort((a, b) => b[1] - a[1] || etat.ordre.indexOf(a[0]) - etat.ordre.indexOf(b[0]))[0];
  if (menteur) titres.push({ id: "meilleur-menteur", nom: "Meilleur menteur", compteId: menteur[0] });
  const recus = new Map();
  for (const cr of crimes) for (const x of cr._trompes) {
    const accuse = x.coupable && joueurDuPersonnage(etat, x.coupable);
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

  const publics = crimes.map(({ _autres, _trompes, ...c }) => c);
  return {
    crimes: publics,
    coupable: publics[0].coupable,
    votes: publics[0].votes,
    commentaire: extras.commentaire || "",
    chronologie: publics[0].chronologie,
    recaps,
    titres,
    scores,
  };
}
