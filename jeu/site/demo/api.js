// Fausse API de démonstration (active seulement avec `?demo` dans l'adresse, voir site/app/api.js).
// Elle répond selon le contrat (jeu/docs/contrats.md) avec le décor public du manoir et des données inventées :
// indices, réponses, coupable et chronologie n'ont aucun lien avec le vrai scénario. Module pur (testable sous Node).
import { DECOR } from "./decor.js";
import { REGLAGES, LIMITES, sitesDe, siteDe } from "../commun/contrat.js";

const MOI = "c_moi";
const AUTRES = {
  c_marc: "Marc", c_sophie: "Sophie", c_karim: "Karim", c_lea: "Léa", c_hugo: "Hugo",
};

// --- Contenu inventé pour la démonstration -------------------------------------------------------------------
const INDICES_DEMO = {
  "hall-portemanteau": { id: "parapluie", nom: "Parapluie mouillé", texte: "Un parapluie encore humide, alors qu'il n'a pas plu de la soirée." },
  "cuisine-buffet": { id: "cle-bureau", nom: "Clé en laiton", texte: "Une petite clé étiquetée « Bureau », glissée derrière les pots de confiture." },
  "salon-piano": { id: "partition", nom: "Partition annotée", texte: "Au crayon, dans la marge d'un nocturne : « minuit, serre »." },
  "biblio-cheminee": { id: "billet", nom: "Billet froissé", texte: "« Je sais ce que vous avez fait à Lyon. » Pas de signature, une écriture appliquée." },
  "bureau-secretaire": { id: "brouillon", nom: "Brouillon de testament", texte: "Un brouillon daté de la veille ; un nom a été rayé si fort que la plume a percé le papier." },
  "serre-etabli": { id: "gants", nom: "Gants de jardin", texte: "Des gants tachés de terre fraîche, posés à l'envers comme si on les avait ôtés en hâte." },
  "chambre-valise": { id: "indicateur", nom: "Indicateur des chemins de fer", texte: "Un train pour Paris est entouré à l'encre : départ 6 h 12." },
};
const DEPART = { id: "invitation", nom: "Carton d'invitation", texte: "« Dîner de famille, samedi 20 h. Votre présence est indispensable. — A. G. »" };
const VIDE = "Vous fouillez avec soin : rien d'intéressant ici.";

const REPLIQUES = {
  albert: {
    accueil: "Mademoiselle. Que puis-je pour vous ?",
    defaut: ["Je sers cette maison depuis trente ans, Mademoiselle. Je sais me taire.", "Je ne saurais dire. Monsieur n'aimait pas que l'on commente ses affaires."],
    mots: [[/heure|soir|nuit|minuit/, "J'ai fait ma dernière ronde à onze heures. Toutes les portes étaient closes, sauf celle de la serre."], [/cl[ée]|bureau/, "Il n'existe que deux clés du bureau. Celle de Monsieur… et une seconde que je n'ai pas revue depuis l'été."]],
    montre: { parapluie: "Ce parapluie ? Il appartient à Madame. Elle ne sort jamais sans lui.", "cle-bureau": "La seconde clé ! Où l'avez-vous trouvée ?" },
  },
  "mme-roux": {
    accueil: "Ah, c'est vous. Faites vite, j'ai une sauce sur le feu.",
    defaut: ["Moi, je reste à mes fourneaux, je ne sais rien de rien.", "Demandez donc à Albert, il fourre son nez partout."],
    mots: [[/heure|soir|nuit|minuit/, "À minuit, j'ai entendu la porte de la serre grincer. Je me suis dit : encore un chat."], [/cl[ée]|buffet|confiture/, "Mon buffet ? Personne n'y touche, sauf pour chiper des confitures."]],
    montre: { partition: "Minuit, serre… C'est l'écriture de Madame, ça, toute en boucles.", "cle-bureau": "Derrière mes confitures ? Quel toupet !" },
  },
};
const ACCUEIL_JOUEUR = "Ce personnage est joué par un autre joueur : écrivez-lui plutôt un message.";

const COUPABLE_DEMO = "clemence";
const CRIME_DEMO = { id: "principal", nom: "Le meurtre de Victor", question: "Qui a tué Victor Grévin ?" };
/** Vote au format du contrat : réponses par crime, et celles du premier crime à la racine. */
const formeVote = (v) => (v ? { crimes: { [CRIME_DEMO.id]: { coupable: v.coupable, justification: v.justification } }, coupable: v.coupable, justification: v.justification } : null);
const CHRONO_DEMO = [
  { heure: "22 h 40", lieu: "salon", personnage: "clemence", fait: "Clémence quitte le salon en prétextant une migraine." },
  { heure: "23 h 05", lieu: "cuisine", personnage: "clemence", fait: "Elle prend la seconde clé du bureau, cachée derrière les confitures." },
  { heure: "23 h 20", lieu: "bureau", personnage: "clemence", fait: "Dans le bureau, elle remplace le testament par l'ancien brouillon." },
  { heure: "23 h 50", lieu: "serre", personnage: "clemence", fait: "Elle sort par la serre et laisse ses gants sur l'établi." },
  { heure: "0 h 10", lieu: "bibliotheque", personnage: "albert", fait: "Albert trouve Monsieur endormi dans son fauteuil. Il ne se réveillera pas." },
];

const MESSAGES_AUTO = {
  c_marc: ["Intéressant… Garde ça pour toi, je ne fais pas confiance à Karim.", "On en reparle au prochain tour ?"],
  c_sophie: ["Je n'ai rien vu, j'étais au salon toute la soirée !", "Tu devrais fouiller la serre."],
  c_karim: ["Moi ? Je dormais comme un loir.", "Tu as trouvé la clé du bureau ?"],
};

// --- Outils ------------------------------------------------------------------------------------------------------
const copie = (o) => JSON.parse(JSON.stringify(o));
const lieu = (id) => DECOR.lieux.find((l) => l.id === id);
const perso = (id) => DECOR.personnages.find((p) => p.id === id);
const pseudo = (c) => (c === MOI ? etat?.moi.pseudo || "Vous" : AUTRES[c]);
let etat;

class Refus extends Error {
  constructor(code, message, statut) { super(message); this.code = code; this.statut = statut; }
}
const refus = (code, message) => { throw new Refus(code, message, { requete_invalide: 400, non_connecte: 401, interdit: 403, introuvable: 404, conflit: 409, partie_lancee: 409, partie_pleine: 409, plus_d_actions: 409, action_impossible: 409, code_invalide: 400 }[code] || 400); };

function prochainSoir(maintenant, heure = "20:00") {
  const [hh, mm] = heure.split(":").map(Number);
  const d = new Date(maintenant);
  d.setHours(hh, mm, 0, 0);
  if (d.getTime() <= maintenant) d.setDate(d.getDate() + 1);
  return d.getTime();
}

function nouveauJeu(partie, joueurs, maintenant) {
  // joueurs : [ { compteId, personnage } ] ; les personnages restants sont joués par l'IA.
  const nbTours = REGLAGES.durees.find((d) => d.id === partie.reglages.duree)?.tours || 3;
  const ia = DECOR.personnages.filter((p) => !joueurs.some((j) => j.personnage === p.id)).map((p) => p.id);
  return {
    tour: 1, nbTours, phase: "jeu", prochainTourLe: partie.reglages.rythme === "hote" ? null : prochainSoir(maintenant, partie.reglages.heureRecit),
    joueurs, ia, actions: LIMITES.actionsParTour, lieu: "hall", explores: ["hall"], fouilles: [], indices: [{ ...DEPART, origine: "depart", tour: 1, de: null }],
    interrogatoire: null, special: 1, vus: {}, messages: [], votes: {}, voteLimite: null, journal: [recit(1, joueurs)], alertes: { email: true },
  };
}

function recit(tour, joueurs) {
  const textes = [
    "La pluie a cessé à l'aube. Auguste Grévin repose dans la bibliothèque, et personne n'a le droit de quitter le manoir avant l'arrivée de l'inspecteur. Albert sert le café d'une main qui tremble.",
    "Toute la journée, on a entendu des pas dans les couloirs. Mme Roux jure qu'on a fouillé sa cuisine pendant la nuit.",
    "Le soir tombe sur la Sologne. Demain, l'inspecteur arrive : chacun devra dire qui, selon lui, a fait le coup.",
    "Un orage gronde au loin. Quelqu'un a laissé la porte de la serre ouverte.",
    "Dernière nuit au manoir : les bougies s'éteignent une à une.",
  ];
  return {
    tour, recit: textes[(tour - 1) % textes.length],
    evenements: tour === 1 ? ["Vous recevez votre rôle et un carton d'invitation."] : [`${AUTRES[joueurs[1]?.compteId] || "Quelqu'un"} a été vu près de la cuisine.`],
    messagesDePersonnages: tour === 2 ? [{ de: "albert", nom: "Albert", texte: "Mademoiselle, il faudrait que je vous parle. Pas devant les autres." }] : [],
  };
}

// Positions inventées des autres personnages, par tour.
const POSITIONS = [
  { edmond: "salon", clemence: "salon", victor: "bibliotheque", albert: "hall", "mme-roux": "cuisine", heloise: "chambre-amis" },
  { edmond: "chambre-amis", clemence: "serre", victor: "hall", albert: "salon", "mme-roux": "cuisine", heloise: "bibliotheque" },
  { edmond: "hall", clemence: "cuisine", victor: "chambre-amis", albert: "bibliotheque", "mme-roux": "hall", heloise: "salon" },
];
const position = (j, id) => POSITIONS[(j.tour - 1) % POSITIONS.length][id] || "hall";

function etatInitial(maintenant) {
  const p = (id, titre, etatP, hote, inscrits, reglages = {}) => ({
    id, titre, scenario: "manoir-grevin", etat: etatP, hote, inscrits,
    reglages: { mode: "suspects", duree: "3j", rythme: "auto", ton: "humour", difficulte: "normale", maxJoueurs: 6, heureRecit: "20:00", ...reglages }, jeu: null,
  });
  const parties = {
    K7RX: p("K7RX", "Le Manoir Grévin", "en_cours", MOI, [MOI, "c_marc", "c_sophie", "c_karim"]),
    M4NR: p("M4NR", "Le Manoir Grévin", "attente", MOI, [MOI, "c_lea", "c_hugo"], { duree: "soiree", ton: "parodie" }),
    P2ZX: p("P2ZX", "Le Manoir Grévin", "attente", "c_sophie", ["c_sophie", "c_karim"], { ton: "serieux" }),
    V9TQ: p("V9TQ", "Le Manoir Grévin", "finie", "c_marc", ["c_marc", MOI, "c_lea"], { duree: "soiree" }),
  };
  const k = parties.K7RX;
  k.jeu = nouveauJeu(k, [{ compteId: MOI, personnage: "heloise" }, { compteId: "c_marc", personnage: "edmond" }, { compteId: "c_sophie", personnage: "clemence" }, { compteId: "c_karim", personnage: "victor" }], maintenant);
  avancerJeu(k.jeu); // la démonstration commence au tour 2
  k.jeu.explores.push("salon");
  k.jeu.messages.push({ id: "m1", de: "c_sophie", a: MOI, texte: "J'ai vu Victor traîner près de la serre hier soir. Tu as trouvé quelque chose ?", le: maintenant - 3600e3, lu: false });
  const v = parties.V9TQ;
  v.jeu = nouveauJeu(v, [{ compteId: "c_marc", personnage: "edmond" }, { compteId: MOI, personnage: "heloise" }, { compteId: "c_lea", personnage: "clemence" }], maintenant);
  v.jeu.tour = v.jeu.nbTours; v.jeu.phase = "revelation";
  v.jeu.votes = { c_marc: { coupable: "victor", justification: "Il ment sur sa soirée." }, [MOI]: { coupable: "clemence", justification: "La partition et les gants mènent à la serre, et Clémence y était." }, c_lea: { coupable: "albert", justification: "Le majordome, évidemment." } };
  return { session: false, moi: { id: MOI, email: "", pseudo: "", role: "admin", reglages: {} }, parties, hotes: [{ id: "c_marc", email: "marc@exemple.fr", pseudo: "Marc", role: "hote" }], suivant: 1 };
}

function avancerJeu(j) {
  if (j.phase === "vote") { j.phase = "cloture"; j.voteLimite = null; return; }
  if (j.phase === "cloture") { j.phase = "revelation"; return; }
  if (j.phase === "revelation") return;
  j.tour += 1;
  j.actions = LIMITES.actionsParTour;
  j.interrogatoire = null;
  j.special = 1;
  if (j.prochainTourLe != null) j.prochainTourLe += 24 * 3600e3;
  j.journal.push(recit(j.tour, j.joueurs));
  if (j.tour >= j.nbTours) { j.phase = "vote"; j.voteLimite = j.prochainTourLe; }
}

// --- Vue joueur (forme du contrat) --------------------------------------------------------------------------------
function vueJoueur(p) {
  const j = p.jeu;
  const moiJ = j.joueurs.find((x) => x.compteId === MOI);
  const fiche = perso(moiJ.personnage);
  const lieuDe = (id) => (id === moiJ.personnage ? j.lieu : position(j, id));
  const joueurDe = (id) => { const x = j.joueurs.find((y) => y.personnage === id); return x ? { compteId: x.compteId, pseudo: pseudo(x.compteId) } : null; };
  const presents = [];
  for (const c of DECOR.personnages) {
    if (c.id === moiJ.personnage) continue;
    const l = lieuDe(c.id);
    if (joueurDe(c.id)) presents.push({ id: c.id, nom: c.nom, lieu: l, joueur: joueurDe(c.id) });
    else if (j.ia.includes(c.id)) {
      if (l === j.lieu) j.vus[c.id] = l;
      if (j.vus[c.id]) presents.push({ id: c.id, nom: c.nom, lieu: j.vus[c.id], joueur: null });
    }
  }
  const verrouille = (id) => !!lieu(id).verrou && !j.indices.some((i) => i.id === lieu(id).verrou.indice);
  return {
    partie: { id: p.id, titre: p.titre, etat: p.etat, phase: j.phase, tour: j.tour, nbTours: j.nbTours, prochainTourLe: j.prochainTourLe, ton: p.reglages.ton, mode: p.reglages.mode, voteLimite: j.voteLimite, rythme: p.reglages.rythme || "auto", hote: p.hote === MOI },
    moi: {
      compteId: MOI, pseudo: pseudo(MOI), identite: null, lieu: j.lieu, site: siteDe(DECOR, j.lieu), actionsRestantes: j.actions,
      personnage: {
        id: fiche.id, nom: fiche.nom, presentation: fiche.presentation, role: "suspect", coupableDe: [],
        sait: ["Vous avez entendu une dispute dans le bureau vers 22 h.", "Votre oncle vous avait prêté de l'argent, que vous n'avez jamais rendu."],
        objectifSecret: "Que personne n'apprenne votre dette avant le vote.",
        actionSpeciale: { id: "ecouter", nom: "Écouter aux portes", description: "Choisissez une pièce voisine : vous apprenez qui s'y trouve (1 action, une fois par tour).", usagesRestants: j.special },
      },
      interrogatoire: j.interrogatoire,
    },
    plan: {
      l: DECOR.habillage.plan.l, h: DECOR.habillage.plan.h, theme: DECOR.habillage.theme, scenario: DECOR.id,
      sites: sitesDe(DECOR).map((x) => ({ id: x.id, nom: x.nom, description: x.description, l: x.plan?.l ?? null, h: x.plan?.h ?? null, entree: x.entree })),
      lieux: DECOR.lieux.map((l) => {
        const explore = j.explores.includes(l.id);
        const v = { id: l.id, nom: l.nom, site: siteDe(DECOR, l.id), plan: l.plan, liaisons: l.liaisons, explore, verrouille: verrouille(l.id) };
        v.elements = explore ? l.elements.map((e) => ({ id: e.id, nom: e.nom, type: e.type, zone: e.zone, fouille: j.fouilles.includes(e.id) })) : [];
        return v;
      }),
    },
    presents,
    personnages: DECOR.personnages.map((c) => ({ id: c.id, nom: c.nom, presentation: c.presentation, portrait: c.portrait, joueur: joueurDe(c.id) })),
    indices: copie(j.indices),
    messagesNonLus: j.messages.filter((m) => m.a === MOI && !m.lu && m.le <= Date.now()).length,
    journal: { dernierTour: j.journal.length, nonLu: !j.journalLu || j.journalLu < j.journal.length },
    vote: { ouvert: j.phase === "vote", limite: j.voteLimite, monVote: formeVote(j.votes[MOI]), votants: Object.keys(j.votes).length, inscrits: j.joueurs.length, crimes: [CRIME_DEMO] },
  };
}

function accessible(j, depart, cible) {
  const verrouille = (id) => !!lieu(id).verrou && !j.indices.some((i) => i.id === lieu(id).verrou.indice);
  const vus = new Set([depart]);
  const file = [depart];
  while (file.length) {
    const l = file.shift();
    for (const v of lieu(l).liaisons) {
      if (vus.has(v)) continue;
      if (v === cible) return !verrouille(v);
      if (verrouille(v)) continue;
      vus.add(v); file.push(v);
    }
  }
  return false;
}

function agir(p, corps) {
  const j = p.jeu;
  if (j.phase !== "jeu") refus("action_impossible", "Le temps de l'enquête est passé : place au vote.");
  if (j.actions < 1) refus("plus_d_actions", "Vous n'avez plus d'action ce tour-ci. L'histoire avance au prochain tour.");
  if (corps.type === "special") {
    if (j.special < 1) refus("action_impossible", "Action spéciale déjà utilisée.");
    const l = lieu(corps.cible || "");
    j.special -= 1; j.actions -= 1;
    if (!l) return { type: "special", action: "ecouter", cible: corps.cible ?? null, texte: corps.cible && perso(corps.cible) ? `Vous suivez ${perso(corps.cible).nom} des yeux : rien ne lui échappe, et rien ne vous échappe.` : "Vous tendez l'oreille : seule l'horloge du hall rompt le silence." };
    const ici = DECOR.personnages.filter((c) => position(j, c.id) === l.id && c.id !== "heloise").map((c) => c.nom);
    return { type: "special", action: "ecouter", cible: l.id, texte: ici.length ? `Derrière la porte (${l.nom}), vous reconnaissez la voix de ${ici.join(" et de ")}.` : `Aucun bruit dans la pièce : ${l.nom}.` };
  }
  if (corps.type === "deplacer") {
    const l = lieu(corps.lieu || "");
    if (!l) refus("requete_invalide", "Pièce inconnue.");
    if (l.id === j.lieu) refus("action_impossible", "Vous y êtes déjà.");
    if (l.verrou && !j.indices.some((i) => i.id === l.verrou.indice)) refus("action_impossible", l.verrou.message);
    if (!accessible(j, j.lieu, l.id)) refus("action_impossible", "Impossible d'y aller d'ici : une porte fermée barre le chemin.");
    j.lieu = l.id; j.actions -= 1; j.interrogatoire = null;
    if (!j.explores.includes(l.id)) j.explores.push(l.id);
    return { type: "deplacer", lieu: l.id, deverrouille: [], texte: `Vous entrez dans la pièce « ${l.nom} ».` };
  }
  if (corps.type === "fouiller") {
    const e = lieu(j.lieu).elements.find((x) => x.id === corps.element);
    if (!e) refus("action_impossible", "Cet objet n'est pas dans la pièce où vous êtes.");
    if (j.fouilles.includes(e.id)) refus("action_impossible", "Vous avez déjà fouillé ici.");
    j.fouilles.push(e.id); j.actions -= 1;
    const ind = INDICES_DEMO[e.id];
    if (ind && !j.indices.some((i) => i.id === ind.id)) {
      const indice = { ...ind, origine: "fouille", tour: j.tour, de: null };
      j.indices.push(indice);
      return { type: "fouiller", element: e.id, indices: [{ id: indice.id, nom: indice.nom, texte: indice.texte }], texte: `Vous trouvez : ${indice.nom}.` };
    }
    return { type: "fouiller", element: e.id, indices: [], texte: VIDE };
  }
  if (corps.type === "interroger") {
    const c = perso(corps.personnage || "");
    if (!c) refus("requete_invalide", "Personnage inconnu.");
    if (!j.ia.includes(c.id)) refus("action_impossible", ACCUEIL_JOUEUR);
    if (position(j, c.id) !== j.lieu) refus("action_impossible", `${c.nom} n'est pas dans cette pièce.`);
    j.actions -= 1;
    j.interrogatoire = { personnage: c.id, questionsRestantes: LIMITES.questionsParInterrogatoire };
    return { type: "interroger", personnage: c.id, questionsRestantes: LIMITES.questionsParInterrogatoire, texte: REPLIQUES[c.id]?.accueil || `${c.nom} vous écoute.` };
  }
  refus("requete_invalide", "Action inconnue.");
}

function questionner(p, corps) {
  const j = p.jeu;
  const it = j.interrogatoire;
  if (!it || it.personnage !== corps.personnage) refus("action_impossible", "Commencez par interroger ce personnage (1 action).");
  if (it.questionsRestantes < 1) refus("action_impossible", "Plus de questions pour cet interrogatoire.");
  const texte = String(corps.texte || "").trim();
  if (!texte && !corps.indice) refus("requete_invalide", "Posez une question ou montrez un indice.");
  if (texte.length > LIMITES.questionMax) refus("requete_invalide", `Question trop longue (${LIMITES.questionMax} caractères au plus).`);
  const r = REPLIQUES[it.personnage] || { defaut: ["…"], mots: [], montre: {} };
  let rep;
  if (corps.indice) {
    if (!j.indices.some((i) => i.id === corps.indice)) refus("requete_invalide", "Vous n'avez pas cet indice.");
    rep = r.montre[corps.indice] || "Cela ne me dit rien du tout.";
  } else rep = r.mots.find(([re]) => re.test(texte.toLowerCase()))?.[1] || r.defaut[(LIMITES.questionsParInterrogatoire - it.questionsRestantes) % r.defaut.length];
  it.questionsRestantes -= 1;
  return { reponse: { texte: rep, cede: false }, questionsRestantes: it.questionsRestantes };
}

function conversations(j) {
  const autres = j.joueurs.filter((x) => x.compteId !== MOI);
  const now = Date.now();
  return autres.map((x) => {
    const fil = j.messages.filter((m) => (m.de === x.compteId || m.a === x.compteId) && m.le <= now);
    const d = fil[fil.length - 1];
    return { compteId: x.compteId, pseudo: pseudo(x.compteId), personnage: x.personnage, nonLus: fil.filter((m) => m.a === MOI && !m.lu).length, dernier: d ? { texte: d.texte, le: d.le, deMoi: d.de === MOI } : null };
  });
}

function revelation(p) {
  const j = p.jeu;
  const nomDe = (id) => perso(id)?.nom || id;
  const r = {
    coupable: { id: COUPABLE_DEMO, nom: nomDe(COUPABLE_DEMO), compteId: j.joueurs.find((x) => x.personnage === COUPABLE_DEMO)?.compteId || null, mobile: "Garder la fortune du manoir avant que le testament ne change (inventé pour la démonstration).", modeOperatoire: "Une seconde clé, un testament échangé, une sortie par la serre (inventé)." },
    votes: j.joueurs.map((x) => {
      const v = j.votes[x.compteId];
      return { compteId: x.compteId, pseudo: pseudo(x.compteId), coupable: v?.coupable || null, justification: v?.justification || "", juste: v?.coupable === COUPABLE_DEMO, note: v ? (v.coupable === COUPABLE_DEMO ? 4 : 1) : 0 };
    }),
    commentaire: `Mesdames, messieurs, c'était ${nomDe(COUPABLE_DEMO)}. Ceux qui ont suivi la partition jusqu'à la serre tenaient le bon fil ; les autres ont été bien aidés par quelques fausses pistes. (Démonstration : ce dénouement est inventé.)`,
    chronologie: CHRONO_DEMO.map((c) => ({ ...c, nomLieu: lieu(c.lieu)?.nom })),
    recaps: j.joueurs.map((x, i) => ({ compteId: x.compteId, pseudo: pseudo(x.compteId), personnage: x.personnage, actions: Array.from({ length: 6 + i }, (_, k) => ({ tour: 1 + (k % j.nbTours), type: ["deplacer", "fouiller", "interroger"][k % 3], cible: null })), indices: [{ id: "invitation", nom: DEPART.nom }], echanges: j.joueurs.filter((y) => y.compteId !== x.compteId).slice(0, 1).map((y) => y.compteId) })),
    titres: [{ id: "fin-limier", nom: "Fin limier", compteId: MOI }, { id: "meilleur-menteur", nom: "Meilleur menteur", compteId: j.joueurs[2]?.compteId || j.joueurs[0].compteId }, { id: "fausse-piste", nom: "Plus belle fausse piste", compteId: j.joueurs[0].compteId }],
    scores: j.joueurs.map((x) => {
      const bon = j.votes[x.compteId]?.coupable === COUPABLE_DEMO;
      const detail = { bonCoupable: bon ? 6 : 0, justification: 3, objectif: 1, trompes: 0 };
      return { compteId: x.compteId, total: bon ? 12 : 4, detail, parCrime: { [CRIME_DEMO.id]: { bonCoupable: detail.bonCoupable, justification: 3, trompes: 0 } } };
    }),
  };
  return { crimes: [{ ...CRIME_DEMO, coupable: r.coupable, chronologie: r.chronologie, votes: r.votes }], ...r };
}

const resume = (p) => ({
  id: p.id, titre: p.titre, scenario: p.scenario, etat: p.etat, reglages: p.reglages,
  hote: { compteId: p.hote, pseudo: pseudo(p.hote) }, nbInscrits: p.inscrits.length,
  ...(p.jeu ? { tour: p.jeu.tour, nbTours: p.jeu.nbTours, phase: p.jeu.phase, prochainTourLe: p.jeu.prochainTourLe } : {}),
});

// --- Routeur ------------------------------------------------------------------------------------------------------
export function creerFausseApi(stockage = null, horloge = () => Date.now()) {
  const CLE = "jeu.demo";
  try { etat = stockage?.getItem(CLE) ? JSON.parse(stockage.getItem(CLE)) : null; } catch { etat = null; }
  etat ??= etatInitial(horloge());
  const sauver = () => { try { stockage?.setItem(CLE, JSON.stringify(etat)); } catch { /* stockage plein ou absent */ } };

  const routes = [
    ["POST", "/api/auth/code", (c) => { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email || "")) refus("requete_invalide", "Adresse e-mail invalide."); etat.emailEnCours = c.email; }],
    ["POST", "/api/auth/verifier", (c) => {
      if (!/^\d{6}$/.test(c.code || "") || c.code === "000000") refus("code_invalide", "Ce code ne correspond pas. Vérifiez l'e-mail reçu.");
      etat.session = true; etat.moi.email = c.email || etat.emailEnCours || "demo@exemple.fr";
      return { compte: etat.moi };
    }],
    ["POST", "/api/auth/deconnexion", () => { etat.session = false; }, "compte"],
    ["GET", "/api/moi", () => ({ compte: etat.moi }), "compte"],
    ["PATCH", "/api/moi", (c) => {
      if (c.pseudo !== undefined) {
        const ps = String(c.pseudo).trim();
        if (!ps || ps.length > LIMITES.pseudoMax) refus("requete_invalide", `Pseudo de 1 à ${LIMITES.pseudoMax} caractères.`);
        etat.moi.pseudo = ps;
      }
      if (c.reglages) etat.moi.reglages = { ...etat.moi.reglages, ...c.reglages };
      return { compte: etat.moi };
    }, "compte"],
    ["DELETE", "/api/moi", () => { etat = etatInitial(horloge()); }, "compte"],
    ["GET", "/api/scenarios", () => ({ scenarios: [{ id: DECOR.id, fiche: copie(DECOR.fiche) }] }), "compte"],
    ["GET", "/api/parties", () => ({ parties: Object.values(etat.parties).filter((p) => p.inscrits.includes(MOI)).map(resume) }), "compte"],
    ["POST", "/api/parties", (c) => {
      for (const k of ["mode", "duree", "ton", "difficulte"]) if (!c[k]) refus("requete_invalide", `Réglage manquant : ${k}.`);
      const alpha = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let id;
      do { id = Array.from({ length: 4 }, (_, i) => alpha[(etat.suivant * 7 + i * 13 + horloge()) % alpha.length]).join(""); etat.suivant += 1; } while (etat.parties[id]);
      etat.parties[id] = { id, titre: DECOR.fiche.titre, scenario: c.scenario || DECOR.id, etat: "attente", hote: MOI, inscrits: [MOI], reglages: { mode: c.mode, duree: c.duree, rythme: c.rythme || "auto", ton: c.ton, difficulte: c.difficulte, maxJoueurs: c.maxJoueurs || DECOR.fiche.joueurs.max, heureRecit: c.heureRecit || "20:00" }, jeu: null };
      return { partie: resume(etat.parties[id]) };
    }, "compte"],
    ["GET", "/api/invitations/:code", (c, { code }) => {
      const p = etat.parties[code?.toUpperCase()];
      if (!p) refus("introuvable", "Aucune partie ne porte ce code.");
      return { titre: p.titre, accroche: DECOR.fiche.accroche, hote: { pseudo: pseudo(p.hote) }, inscrits: p.inscrits.map((x) => ({ pseudo: pseudo(x) })), etat: p.etat };
    }],
    ["GET", "/api/parties/:id", (c, { p }) => ({ partie: resume(p), inscrits: p.inscrits.map((x) => ({ compteId: x, pseudo: pseudo(x), hote: x === p.hote })) }), "partie"],
    ["POST", "/api/parties/:id/rejoindre", (c, { id }) => {
      const p = etat.parties[id];
      if (!p) refus("introuvable", "Aucune partie ne porte ce code.");
      if (!etat.moi.pseudo) refus("requete_invalide", "Choisissez d'abord un pseudo.");
      if (p.inscrits.includes(MOI)) return { partie: resume(p) };
      if (p.etat !== "attente") refus("partie_lancee", "Cette partie a déjà commencé : on ne peut plus la rejoindre.");
      if (p.inscrits.length >= p.reglages.maxJoueurs) refus("partie_pleine", "La partie est complète.");
      p.inscrits.push(MOI);
      return { partie: resume(p) };
    }, "compte"],
    ["POST", "/api/parties/:id/exclure", (c, { p }) => {
      if (p.hote !== MOI) refus("interdit", "Seul l'hôte peut exclure un joueur.");
      if (p.etat !== "attente") refus("partie_lancee", "La partie a déjà commencé.");
      if (c.compteId === MOI) refus("requete_invalide", "L'hôte ne peut pas s'exclure.");
      p.inscrits = p.inscrits.filter((x) => x !== c.compteId);
    }, "partie"],
    ["POST", "/api/parties/:id/lancer", (c, { p }) => {
      if (p.hote !== MOI) refus("interdit", "Seul l'hôte peut lancer la partie.");
      if (p.etat !== "attente") refus("partie_lancee", "La partie a déjà commencé.");
      if (p.inscrits.length < Math.max(LIMITES.joueursMin, DECOR.fiche.joueurs.min)) refus("conflit", `Il faut au moins ${Math.max(LIMITES.joueursMin, DECOR.fiche.joueurs.min)} joueurs pour lancer.`);
      const ordre = ["heloise", "edmond", "clemence", "victor", "albert", "mme-roux"];
      p.etat = "en_cours";
      p.jeu = nouveauJeu(p, p.inscrits.map((x, i) => ({ compteId: x, personnage: ordre[i] })), horloge());
      return { partie: resume(p) };
    }, "partie"],
    ["GET", "/api/parties/:id/etat", (c, { p }) => vueJoueur(p), "jeu"],
    ["POST", "/api/parties/:id/actions", (c, { p }) => ({ resultat: agir(p, c), vue: vueJoueur(p) }), "jeu"],
    ["POST", "/api/parties/:id/questions", (c, { p }) => ({ ...questionner(p, c), vue: vueJoueur(p) }), "jeu"],
    ["POST", "/api/parties/:id/indices/:indice/donner", (c, { p, indice }) => echanger(p, indice, c.a, true), "jeu"],
    ["POST", "/api/parties/:id/indices/:indice/montrer", (c, { p, indice }) => echanger(p, indice, c.a, false), "jeu"],
    ["GET", "/api/parties/:id/messages", (c, { p }, q) => {
      const j = p.jeu, avec = q.get("avec"), now = horloge();
      const messages = avec ? j.messages.filter((m) => (m.de === avec || m.a === avec) && m.le <= now) : [];
      for (const m of messages) if (m.a === MOI) m.lu = true;
      return { conversations: conversations(j), messages: messages.map(({ lu, ...m }) => m) };
    }, "jeu"],
    ["POST", "/api/parties/:id/messages", (c, { p }) => {
      const j = p.jeu, texte = String(c.texte || "").trim();
      if (!texte) refus("requete_invalide", "Message vide.");
      if (texte.length > LIMITES.messageMax) refus("requete_invalide", `Message trop long (${LIMITES.messageMax} caractères au plus).`);
      if (!j.joueurs.some((x) => x.compteId === c.a && c.a !== MOI)) refus("requete_invalide", "Destinataire inconnu.");
      const now = horloge();
      const message = { id: `m${etat.suivant++}`, de: MOI, a: c.a, texte, le: now, tour: j.tour, lu: true };
      j.messages.push(message);
      const auto = MESSAGES_AUTO[c.a];
      if (auto) j.messages.push({ id: `m${etat.suivant++}`, de: c.a, a: MOI, texte: auto[j.messages.length % auto.length], le: now + 2500, lu: false });
      const { lu, ...m } = message;
      return { message: m };
    }, "jeu"],
    ["POST", "/api/parties/:id/vote", (c, { p }) => {
      const j = p.jeu;
      if (j.phase !== "vote") refus("action_impossible", "Le vote n'est pas ouvert.");
      const rep = c.crimes ? c.crimes[CRIME_DEMO.id] || {} : c;
      if (!perso(rep.coupable || "")) refus("requete_invalide", "Choisissez un personnage.");
      const justification = String(rep.justification || "").trim();
      if (justification.length > LIMITES.justificationMax) refus("requete_invalide", `Justification trop longue (${LIMITES.justificationMax} caractères au plus).`);
      j.votes[MOI] = { coupable: rep.coupable, justification };
      for (const x of j.joueurs) if (x.compteId !== MOI && !j.votes[x.compteId]) j.votes[x.compteId] = { coupable: x.compteId === "c_marc" ? "victor" : COUPABLE_DEMO, justification: "Une intuition." };
      return { vote: formeVote(j.votes[MOI]) };
    }, "jeu"],
    ["GET", "/api/parties/:id/revelation", (c, { p }) => {
      if (p.jeu.phase !== "revelation") refus("interdit", "La révélation n'est pas encore ouverte.");
      return revelation(p);
    }, "jeu"],
    ["GET", "/api/parties/:id/journal", (c, { p }) => { p.jeu.journalLu = p.jeu.journal.length; return { tours: copie(p.jeu.journal), alertes: { email: true, notif: false, ...p.jeu.alertes } }; }, "jeu"],
    ["PATCH", "/api/parties/:id/alertes", (c, { p }) => { p.jeu.alertes = { ...p.jeu.alertes, ...c }; return { alertes: { email: true, notif: false, ...p.jeu.alertes } }; }, "jeu"],
    ["GET", "/api/admin/hotes", () => ({ hotes: etat.hotes }), "admin"],
    ["POST", "/api/admin/hotes", (c) => {
      if (!/^[^@\s]+@[^@\s]+$/.test(c.email || "")) refus("requete_invalide", "Adresse e-mail invalide.");
      const h = { id: `c_${etat.suivant++}`, email: c.email, pseudo: c.email.split("@")[0], role: "hote" };
      etat.hotes.push(h);
      return { hote: h };
    }, "admin"],
    ["DELETE", "/api/admin/hotes/:compte", (c, { compte }) => { etat.hotes = etat.hotes.filter((h) => h.id !== compte); }, "admin"],
    ["POST", "/api/admin/parties/:id/arreter", (c, { id }) => { const p = etat.parties[id]; if (!p) refus("introuvable", "Partie inconnue."); p.etat = "arretee"; return { partie: resume(p) }; }, "admin"],
    ["GET", "/api/admin/ia", () => ({ jour: new Date(horloge()).toISOString().slice(0, 10), appels: 42, coutEstime: 0.07, plafonds: { appelsParJour: 2000, appelsParPartie: 400 }, parFournisseur: { "workers-ai": { appels: 40, coutEstime: 0 }, secours: { appels: 2, coutEstime: 0 } } }), "admin"],
    ["POST", "/api/parties/:id/avancer", (c, { p }) => {
      if (p.hote !== MOI && etat.moi.role !== "admin") refus("interdit", "Réservé à l'hôte de la partie");
      if (p.etat !== "en_cours" || ["cloture", "revelation"].includes(p.jeu.phase)) refus("action_impossible", "La partie est terminée.");
      avancerJeu(p.jeu);
      if (p.jeu.phase === "cloture") { avancerJeu(p.jeu); p.etat = "finie"; } // la démo écrit la révélation aussitôt
      return { tour: p.jeu.tour, phase: p.jeu.phase, etat: p.etat, prochainTourLe: p.jeu.prochainTourLe };
    }, "jeu"],
    // Propre à la démonstration : fait avancer l'horloge d'une partie d'un tour.
    ["POST", "/api/demo/parties/:id/avancer", (c, { p }) => { if (p.jeu) { avancerJeu(p.jeu); if (p.jeu.phase === "revelation") p.etat = "finie"; } }, "jeu"],
  ];

  function echanger(p, indice, a, donner) {
    const j = p.jeu;
    const i = j.indices.findIndex((x) => x.id === indice);
    if (i < 0) refus("requete_invalide", "Vous n'avez pas cet indice.");
    if (!j.joueurs.some((x) => x.compteId === a && a !== MOI)) refus("requete_invalide", "Choisissez un autre joueur.");
    if (donner) j.indices.splice(i, 1);
    return { vue: vueJoueur(p) };
  }

  function traiter(methode, chemin, corps) {
    const url = new URL(chemin, "https://demo.invalid");
    const morceaux = url.pathname.split("/").filter(Boolean);
    for (const [m, motif, f, acces] of routes) {
      if (m !== methode) continue;
      const mm = motif.split("/").filter(Boolean);
      if (mm.length !== morceaux.length) continue;
      const params = {};
      if (!mm.every((x, i) => (x.startsWith(":") ? ((params[x.slice(1)] = decodeURIComponent(morceaux[i])), true) : x === morceaux[i]))) continue;
      try {
        if (acces && !etat.session) refus("non_connecte", "Connectez-vous pour continuer.");
        if (params.id && (acces === "partie" || acces === "jeu")) {
          params.p = etat.parties[params.id];
          if (!params.p) refus("introuvable", "Partie introuvable.");
          if (!params.p.inscrits.includes(MOI)) refus("interdit", "Vous ne participez pas à cette partie.");
          if (acces === "jeu" && !params.p.jeu) refus("action_impossible", "La partie n'a pas encore commencé.");
        }
        if (acces === "admin" && etat.moi.role !== "admin") refus("interdit", "Réservé à l'administration.");
        const donnees = f(copie(corps ?? {}), params, url.searchParams);
        sauver();
        return donnees === undefined ? { statut: 204, donnees: null } : { statut: 200, donnees: copie(donnees) };
      } catch (e) {
        if (!(e instanceof Refus)) throw e;
        return { statut: e.statut, donnees: { erreur: { code: e.code, message: e.message } } };
      }
    }
    return { statut: 404, donnees: { erreur: { code: "introuvable", message: "Adresse inconnue." } } };
  }
  return { traiter, etat: () => etat };
}
