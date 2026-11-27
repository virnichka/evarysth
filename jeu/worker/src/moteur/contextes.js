// Contextes envoyés à l'IA (sécurité critique) : chacun ne contient que ce que son destinataire a le droit de savoir.
// - contextePersonnage : ce que ce personnage sait (jamais la vérité complète, jamais le secret d'un autre) ;
// - contexteRecit : ce que le personnage d'un joueur a vu ou appris pendant le tour ;
// - contexteJugement / contexteRevelation : après la clôture des votes seulement (la vérité y figure).
// `appel` ({ partie, compte }) ne sert qu'au décompte des plafonds d'IA : le module ia ne l'envoie jamais au modèle.
import { index, nomDe, nomLieu, pseudoDe, joueursActifs, joueurDuPersonnage } from "./commun.js";
import { crimesTires, reponsesDuVote } from "./verites.js";

/** Pseudo à citer à côté du personnage ; `null` si le joueur incarne son rôle sous sa propre identité (même nom). */
const appel = (j) => (j.identite && !j.parti ? null : pseudoDe(j));

export const MEMOIRE_MAX = 6;
const court = (t, n = 160) => (t && t.length > n ? t.slice(0, n - 1) + "…" : t || "");

/** Faits de la chronologie dont ce personnage est l'auteur ou le témoin. */
function faitsTemoins(scenario, pid) {
  return crimesTires(scenario).flatMap((c) => c.chronologie)
    .filter((f) => f.personnage === pid || (f.temoins || []).includes(pid))
    .map((f) => ({ heure: f.heure, lieu: nomLieu(scenario, f.lieu), fait: f.fait }));
}

/**
 * Contexte d'un personnage de l'IA qui parle au joueur `compteId`.
 * @param options { indice?: id de l'indice montré à cette question }
 */
export function contextePersonnage(etat, scenario, personnageId, compteId, options = {}) {
  const p = index(scenario).personnages.get(personnageId);
  if (!p) return null;
  const j = etat.joueurs[compteId];
  const cle = `${personnageId}|${compteId}`;
  const ind = options.indice ? index(scenario).indices.get(options.indice) : null;
  const cedes = etat.cedes[cle] || [];
  return {
    personnage: {
      id: p.id, nom: p.nom, presentation: p.presentation, caractere: p.caractere,
      sait: [...(p.sait || [])],
      cache: (p.cache || []).map((s) => ({ id: s.id, texte: s.texte, mensonge: s.mensonge ?? null, cedeSi: s.cedeSi ?? null, aveu: s.aveu ?? null })),
      objectifSecret: p.objectifSecret ?? null,
      secours: p.secours,
    },
    temoin: faitsTemoins(scenario, personnageId),
    lieu: nomLieu(scenario, etat.pnj[personnageId]?.lieu),
    interlocuteur: j ? { pseudo: appel(j), personnage: nomDe(scenario, j.personnage), presentation: index(scenario).personnages.get(j.personnage)?.presentation } : null,
    memoire: (etat.memoires[cle] || []).slice(-MEMOIRE_MAX),
    indiceMontre: ind ? { id: ind.id, nom: ind.nom, texte: ind.texte } : null,
    cede: [...cedes],
    ton: etat.reglages.ton,
    difficulte: etat.reglages.difficulte,
    bavard: etat.reglages.difficulte === "facile",
    tour: etat.tour,
    nbTours: etat.nbTours,
    appel: { partie: etat.partieId, compte: compteId },
  };
}

/** Contexte du récit du tour pour un joueur : ce que son personnage a vu ou appris, qui il a croisé. */
export function contexteRecit(etat, scenario, compteId) {
  const j = etat.joueurs[compteId];
  const tc = j.tourCourant;
  const ix = index(scenario);
  const faits = [];
  if (tc.lieux.length) faits.push(`Vous vous êtes rendu : ${tc.lieux.map((l) => nomLieu(scenario, l)).join(", ")}.`);
  for (const iid of tc.indices) faits.push(`Vous avez trouvé : ${ix.indices.get(iid)?.nom ?? iid}.`);
  for (const pid of tc.interroges) faits.push(`Vous avez interrogé ${nomDe(scenario, pid)}.`);
  faits.push(...tc.appris);
  for (const s of tc.special) faits.push(s);
  const croises = tc.croises.map((pid) => {
    const autre = joueurDuPersonnage(etat, pid);
    return autre && appel(autre) ? `${nomDe(scenario, pid)} (${appel(autre)})` : nomDe(scenario, pid);
  });
  if (croises.length) faits.push(`Vous avez croisé ${croises.join(", ")}.`);
  faits.push(`Vous finissez le tour dans la pièce « ${nomLieu(scenario, j.lieu)} ».`);
  return {
    type: "recit",
    ton: etat.reglages.ton,
    tour: etat.tour,
    nbTours: etat.nbTours,
    joueur: { pseudo: appel(j), personnage: nomDe(scenario, j.personnage) },
    lieu: nomLieu(scenario, j.lieu),
    croises,
    faits,
    evenements: [],
    appel: { partie: etat.partieId, compte: compteId },
  };
}

function resumeJoueur(etat, scenario, j) {
  const ix = index(scenario);
  return {
    pseudo: pseudoDe(j),
    personnage: nomDe(scenario, j.personnage),
    actions: j.historique.map((h) => `tour ${h.tour} : ${h.type}${h.cible ? " " + h.cible : ""}`),
    indices: j.indices.map((i) => ix.indices.get(i.id)?.nom ?? i.id),
    votes: etat.votes[j.compteId] ? crimesTires(scenario).map((c) => {
      const r = reponsesDuVote(scenario, etat.votes[j.compteId])[c.id] || {};
      return { question: c.question, coupable: r.coupable ? nomDe(scenario, r.coupable) : null, justification: r.justification || "" };
    }) : null,
  };
}

/**
 * Contexte du jugement (après la clôture des votes). `sujet` : "justification" (note de 0 à `bareme` selon les
 * indices cités, pour le crime `crimeId`, défaut : le premier) ou "objectif" (objectif secret atteint : note ≥ moitié
 * du barème). La vérité est celle du tirage de la partie.
 */
export function contexteJugement(etat, scenario, compteId, sujet = "justification", crimeId) {
  const j = etat.joueurs[compteId];
  const crimes = crimesTires(scenario);
  const crime = crimes.find((c) => c.id === crimeId) || crimes[0];
  const v = reponsesDuVote(scenario, etat.votes[compteId])[crime.id] || null;
  const ix = index(scenario);
  return {
    type: sujet,
    bareme: 5,
    appel: { partie: etat.partieId, compte: compteId },
    ton: etat.reglages.ton,
    crime: { nom: crime.nom, question: crime.question },
    verite: { coupable: nomDe(scenario, crime.coupable), mobile: crime.mobile, modeOperatoire: crime.modeOperatoire },
    joueur: resumeJoueur(etat, scenario, j),
    objectifSecret: ix.personnages.get(j.personnage)?.objectifSecret ?? null,
    vote: v ? { coupable: nomDe(scenario, v.coupable), juste: v.coupable === crime.coupable, justification: v.justification } : null,
    indices: j.indices.map((i) => { const x = ix.indices.get(i.id); return { nom: x?.nom, texte: x?.texte, prouve: x?.prouve, vrai: x?.vrai }; }),
  };
}

/** Contexte du commentaire du maître du jeu (révélation) : ce que chacun a réellement fait. */
export function contexteRevelation(etat, scenario) {
  const crimes = crimesTires(scenario).map((c) => {
    const j = joueurDuPersonnage(etat, c.coupable);
    return { nom: c.nom, question: c.question, coupable: { nom: nomDe(scenario, c.coupable), joueur: j ? appel(j) : null }, mobile: c.mobile, modeOperatoire: c.modeOperatoire };
  });
  const seul = crimes.length === 1;
  return {
    type: "revelation",
    appel: { partie: etat.partieId, compte: "" },
    ton: etat.reglages.ton,
    titre: etat.titre,
    crimes,
    joueurs: etat.ordre.map((c) => resumeJoueur(etat, scenario, etat.joueurs[c])),
    faits: crimes.flatMap((c) => [seul ? `Le coupable était ${c.coupable.nom}.` : `${c.question} ${c.coupable.nom}.`, c.modeOperatoire]).filter(Boolean),
    actifs: joueursActifs(etat).length,
  };
}
