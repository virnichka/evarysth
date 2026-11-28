// Vue d'un joueur : exactement la forme `vueJoueur` du contrat (jeu/docs/contrats.md), rien de plus.
// Jamais de donnée de vérité, de secret d'un autre personnage, ni d'indice qu'il n'a pas ; PNJ visibles seulement dans
// sa pièce (ou à leur dernière position vue) ; un indice faux a la même forme qu'un vrai.
import { index, refuser, pseudoDe, joueursActifs } from "./commun.js";
import { sitesDe, siteDe } from "../../../site/commun/contrat.js";
import { crimesTires, formeDuVote } from "./verites.js";

export function vueJoueur(etat, scenario, compteId) {
  const j = etat.joueurs[compteId];
  if (!j) refuser("interdit", "Vous ne participez pas à cette partie.");
  const ix = index(scenario);
  const p = ix.personnages.get(j.personnage);
  const crimes = crimesTires(scenario);
  const commis = etat.reglages.mode === "suspects" ? crimes.filter((c) => c.coupable === p.id) : [];
  const estCoupable = commis.length > 0;
  // Le joueur coupable sait ce qu'il a fait (ses propres secrets) : c'est sa fiche, pas la solution d'un autre.
  const sait = [...(p.sait || [])];
  if (estCoupable) {
    for (const s of p.cache || []) sait.push(`Votre secret : ${s.texte}${s.mensonge ? ` Votre version : ${s.mensonge}` : ""}`);
  } else {
    for (const s of p.cache || []) sait.push(`À garder pour vous : ${s.texte}`);
  }
  const a = p.actionSpeciale;
  const derniere = etat.journaux[compteId]?.at(-1);
  const voteOuvert = etat.phase === "vote" && etat.etat === "en_cours";
  const mon = etat.votes[compteId];

  const presents = [];
  for (const c of etat.ordre) {
    const o = etat.joueurs[c];
    presents.push({ id: o.personnage, nom: ix.personnages.get(o.personnage)?.nom, lieu: o.lieu, joueur: { compteId: o.compteId, pseudo: pseudoDe(o) } });
  }
  for (const [pid, pnj] of Object.entries(etat.pnj)) {
    let lieu = null;
    if (pnj.lieu === j.lieu) lieu = j.lieu;
    else if (j.vus[pid] && j.vus[pid] !== j.lieu) lieu = j.vus[pid];
    if (lieu) presents.push({ id: pid, nom: ix.personnages.get(pid)?.nom, lieu, joueur: null });
  }

  return {
    partie: {
      id: etat.partieId, titre: etat.titre, etat: etat.etat, phase: etat.phase, tour: etat.tour, nbTours: etat.nbTours,
      prochainTourLe: etat.prochainTourLe, ton: etat.reglages.ton, mode: etat.reglages.mode,
      voteLimite: voteOuvert ? etat.prochainTourLe : null,
      rythme: etat.reglages.rythme || "auto", hote: !!etat.hoteId && etat.hoteId === compteId,
    },
    moi: {
      compteId, pseudo: pseudoDe(j), identite: j.identite ?? null, lieu: j.lieu, site: siteDe(scenario, j.lieu), actionsRestantes: etat.etat === "en_cours" ? j.actions : 0,
      personnage: {
        id: p.id, nom: p.nom, presentation: p.presentation, role: estCoupable ? "coupable" : "suspect",
        coupableDe: commis.map((c) => ({ id: c.id, nom: c.nom })),
        sait, objectifSecret: p.objectifSecret ?? null,
        actionSpeciale: a ? { id: a.id, nom: a.nom, description: a.description, usagesRestants: j.specialRestant } : null,
      },
      interrogatoire: j.interrogatoire ? { ...j.interrogatoire } : null,
    },
    plan: {
      l: scenario.habillage?.plan?.l ?? null, h: scenario.habillage?.plan?.h ?? null, theme: scenario.habillage?.theme ?? "illustre", scenario: scenario.id ?? null,
      sites: sitesDe(scenario).map((x) => ({ id: x.id, nom: x.nom, description: x.description, l: x.plan?.l ?? null, h: x.plan?.h ?? null, entree: x.entree })),
      lieux: scenario.lieux.map((l) => {
        const explore = j.explores.includes(l.id);
        return {
          id: l.id, nom: l.nom, site: siteDe(scenario, l.id), plan: l.plan ?? null, liaisons: [...l.liaisons], explore,
          verrouille: !!l.verrou && !etat.deverrouilles.includes(l.id),
          elements: explore
            ? (l.elements || []).map((e) => ({ id: e.id, nom: e.nom, type: e.type ?? null, zone: e.zone ?? null, fouille: j.fouilles.includes(e.id) }))
            : [],
        };
      }),
    },
    presents,
    // Distribution publique du décor (portraits, liste du vote) : rien de plus que la fiche publique.
    personnages: scenario.personnages.map((x) => {
      const o = Object.values(etat.joueurs).find((jj) => jj.personnage === x.id);
      return { id: x.id, nom: x.nom, presentation: x.presentation, portrait: x.portrait ?? null,
        joueur: o ? { compteId: o.compteId, pseudo: pseudoDe(o) } : null };
    }),
    indices: j.indices.map((x) => {
      const i = ix.indices.get(x.id);
      return { id: x.id, nom: i?.nom ?? x.id, texte: i?.texte ?? "", origine: x.origine, tour: x.tour, de: x.de };
    }),
    messagesNonLus: etat.messages.filter((m) => m.a === compteId && !m.lu).length,
    journal: { dernierTour: derniere ? derniere.tour : null, nonLu: !!derniere && j.journalLu < derniere.tour },
    vote: {
      ouvert: voteOuvert, limite: voteOuvert ? etat.prochainTourLe : null,
      monVote: mon ? (({ le, ...v }) => v)(formeDuVote(scenario, mon)) : null,
      votants: Object.keys(etat.votes).filter((c) => !etat.joueurs[c]?.parti).length,
      inscrits: joueursActifs(etat).length,
      crimes: crimes.map((c) => ({ id: c.id, nom: c.nom, question: c.question })),
    },
  };
}

/** Journal du joueur (récits, événements, messages de personnages, tour par tour) ; le marque comme lu. */
export function journalJoueur(etat, compteId) {
  const j = etat.joueurs[compteId];
  if (!j) refuser("interdit", "Vous ne participez pas à cette partie.");
  const tours = (etat.journaux[compteId] || []).map((e) => ({ ...e, evenements: [...e.evenements], messagesDePersonnages: e.messagesDePersonnages.map((m) => ({ ...m })) }));
  if (tours.length) j.journalLu = tours[tours.length - 1].tour;
  return { tours };
}
