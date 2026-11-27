// Outils communs du moteur : erreurs de jeu, index du scénario, présence des personnages.

/** Erreur métier du moteur ; `code` est un code de ERREURS (contrat), `message` est affichable tel quel. */
export class ErreurJeu extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
export const refuser = (code, message) => { throw new ErreurJeu(code, message); };

const caches = new WeakMap();
/** Index du scénario (lieux, personnages, indices, éléments par id), calculé une fois par objet scénario. */
export function index(scenario) {
  let i = caches.get(scenario);
  if (!i) {
    const par = (liste) => new Map((liste || []).map((x) => [x.id, x]));
    const elements = new Map();
    for (const l of scenario.lieux) for (const e of l.elements || []) elements.set(e.id, { ...e, lieu: l.id });
    i = { lieux: par(scenario.lieux), personnages: par(scenario.personnages), indices: par(scenario.indices), elements };
    caches.set(scenario, i);
  }
  return i;
}

export const PSEUDO_PARTI = "Joueur parti";
export const pseudoDe = (j) => (j.parti ? PSEUDO_PARTI : j.pseudo);
export const joueursActifs = (etat) => etat.ordre.map((c) => etat.joueurs[c]).filter((j) => !j.parti);
export const joueurDuPersonnage = (etat, pid) => etat.ordre.map((c) => etat.joueurs[c]).find((j) => j.personnage === pid) || null;

/** Lieu actuel d'un personnage (joueur ou IA). */
export function lieuDe(etat, pid) {
  const j = joueurDuPersonnage(etat, pid);
  return j ? j.lieu : etat.pnj[pid]?.lieu ?? null;
}

/** Personnages (ids) présents dans un lieu, joueurs compris. */
export function presentsDans(etat, lieu) {
  const ids = Object.entries(etat.pnj).filter(([, p]) => p.lieu === lieu).map(([id]) => id);
  for (const c of etat.ordre) if (etat.joueurs[c].lieu === lieu) ids.push(etat.joueurs[c].personnage);
  return ids;
}

export const nomDe = (scenario, pid) => index(scenario).personnages.get(pid)?.nom ?? pid;
/** Nom d'une pièce ; avec plusieurs sites, suivi du nom de son site (« Bar (Le Galion) »). */
export function nomLieu(scenario, lid) {
  const l = index(scenario).lieux.get(lid);
  if (!l) return lid;
  const site = scenario.sites?.length > 1 ? scenario.sites.find((x) => x.id === l.site)?.nom : null;
  return site ? `${l.nom} (${site})` : l.nom;
}

/** Un indice peut-il apparaître pour ce joueur maintenant (tour, prérequis, difficulté) ? */
export function indiceDisponible(etat, indice, joueur) {
  const a = indice.apparition || {};
  if (a.difficultes && !a.difficultes.includes(etat.reglages.difficulte)) return false;
  if (a.tourMin && etat.tour < Math.ceil((etat.nbTours * a.tourMin) / 5)) return false;
  if (a.requiert && joueur && !a.requiert.every((id) => joueur.indices.some((x) => x.id === id))) return false;
  return true;
}

export const possede = (joueur, indiceId) => joueur.indices.some((x) => x.id === indiceId);

/** Note ce que le joueur voit dans sa pièce : PNJ présents (dernière position vue) et personnes croisées ce tour. */
export function observer(etat, compteId) {
  const j = etat.joueurs[compteId];
  for (const pid of presentsDans(etat, j.lieu)) {
    if (pid === j.personnage) continue;
    if (etat.pnj[pid]) j.vus[pid] = j.lieu;
    if (!j.tourCourant.croises.includes(pid)) j.tourCourant.croises.push(pid);
  }
}

export const nouveauTourCourant = () => ({ lieux: [], croises: [], indices: [], interroges: [], appris: [], special: [] });
