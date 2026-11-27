// Partie simulée avec le moteur (fonctions pures, sans IA ni Cloudflare) : des joueurs méthodiques explorent, fouillent,
// montrent leurs indices à tous, font céder les personnages de l'IA, puis votent d'après les indices réunis.
// Sert à vérifier qu'un scénario se résout pour un réglage donné (outils/simuler-partie.mjs, tests).
import { creerEtat, agir, noterReponse, avancerTour, reveler, ErreurJeu } from "../worker/src/moteur/index.js";
import { voisins } from "../site/commun/contrat.js";

const essayer = (f) => { try { return f(); } catch (e) { if (e instanceof ErreurJeu) return null; throw e; } };

/**
 * @param scenario scénario complet
 * @param o { joueurs: nombre, duree, difficulte, ton, graine }
 * @returns {{ etat, revelation, votes: { personnage, vote }[], justes: number, indicesTrouves: string[] }}
 */
export function simulerPartie(scenario, o = {}) {
  const n = o.joueurs ?? 2;
  const reglages = { mode: "suspects", duree: o.duree ?? "soiree", ton: o.ton ?? "humour", difficulte: o.difficulte ?? "normale" };
  const comptes = Array.from({ length: n }, (_, k) => ({ compteId: `c${k + 1}`, pseudo: `Joueur ${k + 1}` }));
  let t = Date.UTC(2026, 10, 27, 18, 0);
  const etat = creerEtat(scenario, reglages, comptes, o.graine ?? 1, { maintenant: t });
  const lieux = new Map(scenario.lieux.map((l) => [l.id, l]));
  const coupable = scenario.verite.coupable;
  const tente = new Set(); // personnage|indice déjà montrés

  const distances = (depuis) => {
    const d = new Map([[depuis, 0]]);
    const file = [depuis];
    while (file.length) {
      const x = file.shift();
      for (const v of voisins(scenario, x)) if (!d.has(v)) { d.set(v, d.get(x) + 1); file.push(v); }
    }
    return d;
  };

  const jouerUneAction = (c, visees) => {
    const j = etat.joueurs[c];
    // 1. Montrer un indice à un personnage de l'IA qu'il ferait céder.
    for (const [pid, p] of Object.entries(etat.pnj)) {
      if (p.lieu !== j.lieu) continue;
      const perso = scenario.personnages.find((x) => x.id === pid);
      const montrable = (perso.cache || []).map((s) => s.cedeSi?.indice).find((i) => i && j.indices.some((x) => x.id === i) && !tente.has(`${pid}|${i}|${c}`));
      if (!montrable) continue;
      if (j.interrogatoire?.personnage !== pid && !essayer(() => agir(etat, scenario, c, { type: "interroger", personnage: pid }, t))) continue;
      const q = essayer(() => agir(etat, scenario, c, { route: "questions", personnage: pid, texte: "Expliquez-moi ceci.", indice: montrable }, t));
      tente.add(`${pid}|${montrable}|${c}`);
      if (q) noterReponse(etat, scenario, c, q.ia, { texte: q.ia.repli });
      return true;
    }
    // 2. Le coupable utilise son action spéciale au tour 2.
    if (j.personnage === coupable && j.specialRestant > 0 && etat.tour >= 2) {
      const el = lieux.get(j.lieu).elements[0];
      if (essayer(() => agir(etat, scenario, c, { type: "special", cible: el?.id ?? null }, t))) return true;
    }
    // 3. Fouiller un élément pas encore fouillé ici.
    const ici = lieux.get(j.lieu).elements.find((e) => !j.fouilles.includes(e.id));
    if (ici) return !!essayer(() => agir(etat, scenario, c, { type: "fouiller", element: ici.id }, t));
    // 4. Aller vers la pièce la plus proche qui a encore des éléments à fouiller (en évitant celles visées par d'autres).
    const d = distances(j.lieu);
    const cibles = scenario.lieux.filter((l) => l.id !== j.lieu && l.elements.some((e) => !j.fouilles.includes(e.id)))
      .sort((a, b) => (visees.has(a.id) - visees.has(b.id)) || (d.get(a.id) ?? 99) - (d.get(b.id) ?? 99));
    for (const l of cibles) {
      if (essayer(() => agir(etat, scenario, c, { type: "deplacer", lieu: l.id }, t))) { visees.add(l.id); return true; }
    }
    // 5. Refouiller (un indice peut n'apparaître qu'à un tour plus avancé ou avec un prérequis).
    const encore = lieux.get(j.lieu).elements[etat.tour % Math.max(1, lieux.get(j.lieu).elements.length)];
    if (encore) return !!essayer(() => agir(etat, scenario, c, { type: "fouiller", element: encore.id }, t));
    return false;
  };

  const partager = () => {
    for (const c of etat.ordre) {
      const j = etat.joueurs[c];
      if (j.personnage === coupable) continue; // le coupable garde ses trouvailles
      for (const i of [...j.indices]) for (const a of etat.ordre) {
        if (a !== c && !etat.joueurs[a].indices.some((x) => x.id === i.id)) agir(etat, scenario, c, { route: "montrer", a, indice: i.id }, t);
      }
    }
  };

  for (;;) {
    const visees = new Set();
    for (let k = 0; k < etat.regles.actions; k++) for (const c of etat.ordre) if (etat.joueurs[c].actions > 0) jouerUneAction(c, visees);
    partager();
    if (etat.phase === "vote") break;
    t += 20 * 60_000;
    avancerTour(etat, scenario, t);
  }

  // Vote : chaque indice détenu compte (accuse +1, disculpe −2), vrai ou faux, comme un joueur qui ignore lesquels sont vrais.
  const indices = new Map(scenario.indices.map((i) => [i.id, i]));
  const votes = [];
  for (const c of etat.ordre) {
    const j = etat.joueurs[c];
    const score = new Map(scenario.personnages.map((p) => [p.id, 0]));
    for (const { id } of j.indices) {
      const i = indices.get(id);
      for (const p of i.accuse || []) score.set(p, score.get(p) + 1);
      for (const p of i.disculpe || []) score.set(p, score.get(p) - 2);
    }
    const classes = [...score].filter(([p]) => p !== j.personnage).sort((a, b) => b[1] - a[1]);
    const choix = j.personnage === coupable ? classes.find(([p]) => p !== coupable)[0] : classes[0][0];
    agir(etat, scenario, c, { route: "vote", coupable: choix, justification: "D'après les indices réunis." }, t);
    votes.push({ personnage: j.personnage, vote: choix });
  }
  const revelation = reveler(etat, scenario, {});
  const trouves = new Set(etat.ordre.flatMap((c) => etat.joueurs[c].indices.map((i) => i.id)));
  return {
    etat, revelation, votes,
    justes: votes.filter((x) => x.personnage !== coupable && x.vote === coupable).length,
    enqueteurs: votes.filter((x) => x.personnage !== coupable).length,
    indicesTrouves: [...trouves],
  };
}
