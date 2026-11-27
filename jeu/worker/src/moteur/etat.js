// Création de l'état d'une partie : rôles, positions de départ, indices de départ, nombre de tours, échéance.
import { LIMITES, REGLAGES } from "../../../site/commun/contrat.js";
import { graineDe, melanger, choisir } from "./alea.js";
import { dureeDe, echeance } from "./temps.js";
import { index, refuser, observer, nouveauTourCourant, indiceDisponible } from "./commun.js";
import { entrerDansLeTour } from "./tours.js";
import { tirage, projeter, coupablesTires } from "./verites.js";

/**
 * @param scenario scénario complet (schéma format 1)
 * @param reglages { mode, duree, ton, difficulte, heureRecit?, fuseau? }
 * @param joueurs [ { compteId, pseudo, personnage? } ] (personnage = attribution de l'hôte)
 * @param graine nombre ou texte : même graine, même partie
 * @param options { partie: { id, titre }, maintenant, variantes?: { crimeId: varianteId } (tirage imposé) }
 */
export function creerEtat(scenarioEcrit, reglages, joueurs, graine, options = {}) {
  // Une variante par crime, tirée sur un flux de hasard à part ; tout le reste se joue sur le scénario projeté.
  const g = graine ?? Date.now();
  const tire = tirage(scenarioEcrit, g, options.variantes);
  const scenario = projeter(scenarioEcrit, tire);
  const ix = index(scenario);
  const r = { ...REGLAGES.defaut, ...(reglages || {}) };
  delete r.scenario;
  if (!Array.isArray(joueurs) || joueurs.length < 1) refuser("requete_invalide", "Aucun joueur inscrit.");
  if (new Set(joueurs.map((j) => j.compteId)).size !== joueurs.length) refuser("requete_invalide", "Un joueur est inscrit deux fois.");
  const jouables = scenario.personnages.filter((p) => p.jouable).map((p) => p.id);
  if (joueurs.length > jouables.length) refuser("requete_invalide", `Ce scénario accepte au plus ${jouables.length} joueurs.`);

  const etat = { alea: graineDe(g) };
  // Attribution : celle de l'hôte si elle est valide, puis chaque coupable tiré (mode Suspects) à un joueur tiré au sort,
  // un joueur différent tant qu'il en reste (le premier coupable va toujours à un joueur).
  const attribues = new Map();
  for (const j of joueurs) {
    if (j.personnage && jouables.includes(j.personnage) && ![...attribues.values()].includes(j.personnage)) attribues.set(j.compteId, j.personnage);
  }
  if (r.mode === "suspects") {
    coupablesTires(scenario).forEach((coupable, rang) => {
      if (!jouables.includes(coupable) || [...attribues.values()].includes(coupable)) return;
      const libres = joueurs.filter((j) => !attribues.has(j.compteId));
      if (!libres.length && rang > 0) return;
      const elu = choisir(etat, libres.length ? libres : joueurs);
      attribues.set(elu.compteId, coupable);
    });
  }
  const restants = melanger(etat, jouables.filter((p) => ![...attribues.values()].includes(p)));
  for (const j of joueurs) if (!attribues.has(j.compteId)) attribues.set(j.compteId, restants.shift());

  const nbTours = dureeDe(r.duree).tours;
  const depart = (scenario.lieux.find((l) => l.depart) || scenario.lieux[0]).id;
  const maintenant = options.maintenant ?? Date.now();
  Object.assign(etat, {
    version: 1,
    partieId: options.partie?.id ?? null,
    titre: options.partie?.titre ?? scenario.fiche?.titre ?? "",
    hoteId: options.partie?.hoteId ?? null,
    scenarioId: scenario.id,
    tirage: tire,
    reglages: { mode: r.mode, duree: r.duree, rythme: r.rythme || "auto", ton: r.ton, difficulte: r.difficulte, heureRecit: r.heureRecit, fuseau: r.fuseau },
    regles: {
      actions: scenario.regles?.actionsParTour ?? LIMITES.actionsParTour,
      questions: scenario.regles?.questionsParInterrogatoire ?? LIMITES.questionsParInterrogatoire,
    },
    nbTours, tour: 1, phase: nbTours === 1 ? "vote" : "jeu", etat: "en_cours",
    lanceLe: maintenant, prochainTourLe: null,
    ordre: joueurs.map((j) => j.compteId),
    joueurs: {}, pnj: {}, deverrouilles: [], memoires: {}, cedes: {}, messages: [], compteurMessages: 0,
    votes: {}, revelation: null, journaux: {},
  });
  for (const j of joueurs) {
    const pid = attribues.get(j.compteId);
    const special = ix.personnages.get(pid).actionSpeciale;
    etat.joueurs[j.compteId] = {
      compteId: j.compteId, pseudo: String(j.pseudo || "Joueur").slice(0, LIMITES.pseudoMax), parti: false,
      identite: j.identite ? { prenom: j.identite.prenom, nom: j.identite.nom || "", genre: j.identite.genre } : null,
      personnage: pid, lieu: depart, actions: etat.regles.actions, explores: [depart], fouilles: [], indices: [],
      interrogatoire: null, vus: {}, specialRestant: special ? special.usages : 0, historique: [], journalLu: -1,
      tourCourant: nouveauTourCourant(),
    };
    etat.journaux[j.compteId] = [];
  }
  for (const p of scenario.personnages) if (!etat.ordre.some((c) => etat.joueurs[c].personnage === p.id)) etat.pnj[p.id] = { lieu: null };

  // Indices de départ (remis aux personnages listés), filtrés par la difficulté.
  for (const ind of scenario.indices) {
    if (!ind.depart || !indiceDisponible(etat, ind, null)) continue;
    for (const c of etat.ordre) {
      const j = etat.joueurs[c];
      if (ind.depart.includes(j.personnage)) j.indices.push({ id: ind.id, origine: "depart", tour: 0, de: null });
    }
  }
  // Tour 1 : emplois du temps et événements des tours 0 et 1 (récit de départ, journal « tour 0 »).
  entrerDansLeTour(etat, scenario, 1, { depuis: 0 });
  for (const c of etat.ordre) observer(etat, c);
  etat.prochainTourLe = echeance(etat.reglages, null, maintenant);
  return etat;
}
