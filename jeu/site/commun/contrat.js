// Contrat commun au navigateur et au Worker du jeu (module ES, sans dépendance).
// Le Worker l'importe (`../../site/commun/contrat.js`), le front le charge tel quel. Détail : jeu/docs/contrats.md.

export const NOM_DU_JEU = "Evarysth — Enquêtes";
export const VERSION_CONTRAT = 1;

/** Limites et valeurs par défaut (cahier des charges, « Points ouverts »). */
export const LIMITES = Object.freeze({
  codeChiffres: 6,
  codeValiditeMin: 10,
  codeEssais: 5,
  codeEnvoisParHeure: 3,
  sessionJours: 90,
  actionsParTour: 3,
  questionsParInterrogatoire: 3,
  pseudoMax: 24,
  prenomMax: 30,
  nomFamilleMax: 40,
  messageMax: 1000,
  questionMax: 300,
  justificationMax: 600,
  corpsMaxOctets: 32 * 1024,
  joueursMin: 2,
  joueursMax: 10,
  emailsParJourEtPartie: 1,
  crimesMax: 3, // crimes d'un scénario (un vote par crime)
  variantesParCrime: 4, // versions de la vérité tirées au sort, par crime
});

/** Réglages d'une partie ; `v1: false` = prévu mais pas encore proposé. */
export const REGLAGES = Object.freeze({
  modes: [
    { id: "suspects", nom: "Suspects", aide: "Le coupable est l'un des joueurs", v1: true },
    { id: "equipe", nom: "Enquête en équipe", aide: "Tous enquêtent ensemble", v1: false },
    { id: "rivaux", nom: "Enquêteurs rivaux", aide: "Chacun pour soi", v1: false },
  ],
  durees: [
    { id: "soiree", nom: "Soirée", aide: "Environ 2 h, 5 tours de 20 min", tours: 5, minutesParTour: 20, v1: true },
    { id: "3j", nom: "3 jours", aide: "Un tour par jour", tours: 3, v1: true },
    { id: "5j", nom: "5 jours", aide: "Un tour par jour", tours: 5, v1: false },
  ],
  /** Rythme des tours : à l'heure prévue par la durée, ou seulement quand l'hôte lance la suite (sans échéance). */
  rythmes: [
    { id: "auto", nom: "Automatique", aide: "L'histoire avance à l'heure prévue" },
    { id: "hote", nom: "Par l'hôte", aide: "L'hôte lance chaque tour quand tout le monde est prêt (idéal pour tester)" },
  ],
  tons: [
    { id: "serieux", nom: "Sérieux" },
    { id: "humour", nom: "Mystère avec humour" },
    { id: "parodie", nom: "Parodie" },
  ],
  difficultes: [
    { id: "facile", nom: "Facile" },
    { id: "normale", nom: "Normale" },
    { id: "difficile", nom: "Difficile" },
  ],
  defaut: { scenario: "manoir-grevin", mode: "suspects", duree: "3j", rythme: "auto", ton: "humour", difficulte: "normale", heureRecit: "20:00", fuseau: "Europe/Paris" },
});

/** États d'une partie (D1 `parties.etat`) et phases de jeu (vue joueur `partie.phase`). */
export const ETATS_PARTIE = Object.freeze(["attente", "en_cours", "finie", "arretee"]);
/** `cloture` : votes clos, la révélation s'écrit (plus aucune action ni vote). */
export const PHASES = Object.freeze(["jeu", "vote", "cloture", "revelation"]);

/** Rôles d'utilisateur (D1 `comptes.role`). */
export const ROLES = Object.freeze(["joueur", "hote", "admin"]);

/** Types d'action (POST /api/parties/:id/actions). Interroger = 1 action, puis `questionsParInterrogatoire` questions. */
export const ACTIONS = Object.freeze(["deplacer", "fouiller", "interroger", "special"]);

/** Codes d'erreur de l'API : réponse `{ erreur: { code, message } }` avec le statut HTTP indiqué. */
export const ERREURS = Object.freeze({
  requete_invalide: 400,
  non_connecte: 401,
  interdit: 403,
  introuvable: 404,
  methode: 405,
  conflit: 409,
  partie_lancee: 409,
  partie_pleine: 409,
  plus_d_actions: 409,
  action_impossible: 409,
  trop_volumineux: 413,
  trop_de_demandes: 429,
  code_invalide: 400,
  code_expire: 400,
  plafond_ia: 429,
  erreur_serveur: 500,
  non_implemente: 501,
});

/** Routes de l'API (préfixe /api). `acces` : aucun | compte | hote | admin ; `lot` : session qui l'implémente. */
export const ROUTES = Object.freeze([
  { m: "GET", p: "/api/sante", acces: "aucun", lot: "socle" },
  // A — comptes et parties
  { m: "POST", p: "/api/auth/code", acces: "aucun", lot: "A" },
  { m: "POST", p: "/api/auth/verifier", acces: "aucun", lot: "A" },
  { m: "POST", p: "/api/auth/deconnexion", acces: "compte", lot: "A" },
  { m: "GET", p: "/api/moi", acces: "compte", lot: "A" },
  { m: "PATCH", p: "/api/moi", acces: "compte", lot: "A" },
  { m: "DELETE", p: "/api/moi", acces: "compte", lot: "A" },
  { m: "GET", p: "/api/scenarios", acces: "hote", lot: "A" },
  { m: "GET", p: "/api/parties", acces: "compte", lot: "A" },
  { m: "POST", p: "/api/parties", acces: "hote", lot: "A" },
  { m: "GET", p: "/api/invitations/:code", acces: "aucun", lot: "A" },
  { m: "GET", p: "/api/parties/:id", acces: "compte", lot: "A" },
  { m: "POST", p: "/api/parties/:id/rejoindre", acces: "compte", lot: "A" },
  { m: "PUT", p: "/api/parties/:id/identite", acces: "compte", lot: "A" },
  { m: "POST", p: "/api/parties/:id/exclure", acces: "hote", lot: "A" },
  { m: "POST", p: "/api/parties/:id/lancer", acces: "hote", lot: "A" },
  { m: "GET", p: "/api/admin/hotes", acces: "admin", lot: "A" },
  { m: "POST", p: "/api/admin/hotes", acces: "admin", lot: "A" },
  { m: "DELETE", p: "/api/admin/hotes/:compte", acces: "admin", lot: "A" },
  { m: "POST", p: "/api/admin/parties/:id/arreter", acces: "admin", lot: "A" },
  { m: "PUT", p: "/api/admin/scenarios/:scenario", acces: "admin", lot: "A" },
  // B — moteur (relayé au Durable Object de la partie)
  { m: "GET", p: "/api/parties/:id/etat", acces: "compte", lot: "B" },
  { m: "POST", p: "/api/parties/:id/actions", acces: "compte", lot: "B" },
  { m: "POST", p: "/api/parties/:id/questions", acces: "compte", lot: "B" },
  { m: "POST", p: "/api/parties/:id/indices/:indice/donner", acces: "compte", lot: "B" },
  { m: "POST", p: "/api/parties/:id/indices/:indice/montrer", acces: "compte", lot: "B" },
  { m: "GET", p: "/api/parties/:id/messages", acces: "compte", lot: "B" },
  { m: "POST", p: "/api/parties/:id/messages", acces: "compte", lot: "B" },
  { m: "POST", p: "/api/parties/:id/vote", acces: "compte", lot: "B" },
  { m: "GET", p: "/api/parties/:id/revelation", acces: "compte", lot: "B" },
  { m: "POST", p: "/api/parties/:id/avancer", acces: "compte", lot: "B" },
  // C — IA
  { m: "GET", p: "/api/admin/ia", acces: "admin", lot: "C" },
  // F — alertes et journal
  { m: "GET", p: "/api/parties/:id/journal", acces: "compte", lot: "F" },
  { m: "PATCH", p: "/api/parties/:id/alertes", acces: "compte", lot: "F" },
  { m: "GET", p: "/api/desinscription", acces: "aucun", lot: "F" },
]);

/** Identité d'un joueur dans l'histoire (scénarios à `fiche.identites`) : genre `m` ou `f`. */
export const GENRES = Object.freeze(["m", "f"]);

/** Repère de rôle dans un texte de scénario : `{id}`, `{id.prenom}`, `{id.nom}`, `{id:forme masculine|forme féminine}`. */
export const REPERE = /\{([a-z0-9-]+)(?:\.(prenom|nom)|:([^{}|]*)\|([^{}|]*))?\}/g;

/** Site implicite d'un scénario sans `sites` : un seul lieu principal, nom `null` (rien à afficher). */
export const SITE_IMPLICITE = "principal";

const cachesSites = new WeakMap();
/**
 * Sites d'un scénario (ou d'un décor public), dans l'ordre du scénario :
 * `[{ id, nom, description, plan, lieux: [ids de salles], entree }]`. `entree` = la salle `entree: true` du site, à
 * défaut sa 1re salle (`null` pour un site sans salle). Sans `sites` : un seul site implicite qui contient tout.
 */
export function sitesDe(scenario) {
  let r = cachesSites.get(scenario);
  if (r) return r;
  const lieux = scenario.lieux || [];
  const declares = scenario.sites?.length ? scenario.sites : [{ id: SITE_IMPLICITE, nom: null }];
  const implicite = !scenario.sites?.length;
  r = declares.map((s) => {
    const salles = lieux.filter((l) => (implicite ? true : l.site === s.id));
    return { id: s.id, nom: s.nom ?? null, description: s.description ?? null, plan: s.plan ?? scenario.habillage?.plan ?? null,
      lieux: salles.map((l) => l.id), entree: (salles.find((l) => l.entree) || salles[0])?.id ?? null };
  });
  cachesSites.set(scenario, r);
  return r;
}

/** Site (id) d'une salle, ou `null` si la salle ou son site est inconnu. */
export function siteDe(scenario, lieuId) {
  return sitesDe(scenario).find((s) => s.lieux.includes(lieuId))?.id ?? null;
}

/**
 * Salles atteignables en un pas depuis `lieuId` : ses liaisons (même site), plus la salle d'entrée de chaque autre
 * site (changer de site part de n'importe quelle salle et arrive à l'entrée). Un déplacement coûte 1 action, quel que
 * soit le nombre de pas.
 */
export function voisins(scenario, lieuId) {
  const l = (scenario.lieux || []).find((x) => x.id === lieuId);
  if (!l) return [];
  const ici = siteDe(scenario, lieuId);
  const autres = sitesDe(scenario).filter((s) => s.id !== ici && s.entree).map((s) => s.entree);
  return [...l.liaisons, ...autres.filter((id) => !l.liaisons.includes(id))];
}
