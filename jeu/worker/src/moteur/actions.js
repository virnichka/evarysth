// Actions d'un joueur : déplacer, fouiller, interroger, action spéciale (1 action chacune) ; questions, indices,
// messages et vote (gratuits). Fonctions pures : l'appel à l'IA d'une question est fait par l'appelant (deroulement.js).
import { LIMITES, voisins, siteDe, sitesDe } from "../../../site/commun/contrat.js";
import { choisir } from "./alea.js";
import { index, refuser, observer, possede, indiceDisponible, pseudoDe, nomDe } from "./commun.js";
import { nomComplet } from "./identites.js";
import { contextePersonnage, MEMOIRE_MAX } from "./contextes.js";
import { crimesTires, coupablesPossibles, formeDuVote } from "./verites.js";

const texte = (v, max, nom) => {
  if (v == null || v === "") return "";
  if (typeof v !== "string") refuser("requete_invalide", `${nom} : texte attendu.`);
  const t = v.trim();
  if (t.length > max) refuser("requete_invalide", `${nom} : ${max} caractères au plus.`);
  return t;
};
const court = (t, n = 160) => (t && t.length > n ? t.slice(0, n - 1) + "…" : t || "");

function joueurEnJeu(etat, compteId) {
  const j = etat.joueurs[compteId];
  if (!j || j.parti) refuser("interdit", "Vous ne participez pas à cette partie.");
  if (etat.etat !== "en_cours") refuser("action_impossible", "La partie est terminée.");
  if (etat.phase === "cloture") refuser("action_impossible", "La révélation se prépare… plus aucune action possible.");
  return j;
}

function depenser(etat, j, type, cible) {
  if (j.actions <= 0) refuser("plus_d_actions", "Plus d'action pour ce tour : la suite au prochain récit.");
  j.actions -= 1;
  j.historique.push({ tour: etat.tour, type, cible: cible ?? null });
}

const estVerrouille = (etat, lieu) => !!lieu.verrou && !etat.deverrouilles.includes(lieu.id);

/**
 * Chemin (liste d'ids, départ exclu) vers `cible` sans traverser de pièce verrouillée dont le joueur n'a pas la clé ;
 * changer de site passe par la salle d'entrée du site visé (`voisins`).
 */
function chemin(etat, scenario, j, cible) {
  const ix = index(scenario);
  const passable = (l) => !estVerrouille(etat, l) || possede(j, l.verrou.indice);
  const parents = new Map([[j.lieu, null]]);
  const file = [j.lieu];
  while (file.length) {
    const id = file.shift();
    if (id === cible) break;
    for (const v of voisins(scenario, id)) {
      const l = ix.lieux.get(v);
      if (!l || parents.has(v) || !passable(l)) continue;
      parents.set(v, id);
      file.push(v);
    }
  }
  if (!parents.has(cible)) return null;
  const route = [];
  for (let id = cible; id !== j.lieu; id = parents.get(id)) route.unshift(id);
  return route;
}

function deplacer(etat, scenario, j, d) {
  const ix = index(scenario);
  const lieu = ix.lieux.get(d.lieu);
  if (!lieu) refuser("introuvable", "Pièce inconnue.");
  if (lieu.id === j.lieu) refuser("action_impossible", "Vous êtes déjà dans cette pièce.");
  const route = chemin(etat, scenario, j, lieu.id);
  if (!route) {
    if (estVerrouille(etat, lieu)) refuser("action_impossible", lieu.verrou.message || "Cette pièce est fermée à clé.");
    refuser("action_impossible", "Impossible d'atteindre cette pièce : une porte fermée barre le chemin.");
  }
  depenser(etat, j, "deplacer", lieu.id);
  const avant = siteDe(scenario, j.lieu);
  const ouvertes = route.filter((id) => estVerrouille(etat, ix.lieux.get(id)));
  etat.deverrouilles.push(...ouvertes);
  j.lieu = lieu.id;
  j.interrogatoire = null;
  for (const id of route) if (!j.tourCourant.lieux.includes(id)) j.tourCourant.lieux.push(id);
  if (!j.explores.includes(lieu.id)) j.explores.push(lieu.id);
  observer(etat, j.compteId);
  const ouverte = ouvertes.length ? " Vous ouvrez la porte fermée à clé." : "";
  const site = siteDe(scenario, lieu.id);
  if (site !== avant) {
    const nom = sitesDe(scenario).find((x) => x.id === site)?.nom || "un autre lieu";
    return { type: "deplacer", lieu: lieu.id, site, deverrouille: ouvertes, texte: `Vous vous rendez à « ${nom} » : pièce « ${lieu.nom} ».${ouverte}` };
  }
  return { type: "deplacer", lieu: lieu.id, deverrouille: ouvertes, texte: `Vous entrez dans la pièce « ${lieu.nom} ».${ouverte}` };
}

function fouiller(etat, scenario, j, d) {
  const el = index(scenario).elements.get(d.element);
  if (!el) refuser("introuvable", "Élément inconnu.");
  if (el.lieu !== j.lieu) refuser("action_impossible", "Cet élément n'est pas dans votre pièce.");
  depenser(etat, j, "fouiller", el.id);
  if (!j.fouilles.includes(el.id)) j.fouilles.push(el.id);
  const trouves = scenario.indices.filter((i) => i.element === el.id && (!i.lieu || i.lieu === el.lieu) && !possede(j, i.id) && indiceDisponible(etat, i, j));
  for (const i of trouves) {
    j.indices.push({ id: i.id, origine: "fouille", tour: etat.tour, de: null });
    j.tourCourant.indices.push(i.id);
  }
  return {
    type: "fouiller", element: el.id,
    indices: trouves.map((i) => ({ id: i.id, nom: i.nom, texte: i.texte })),
    texte: trouves.length ? `Vous trouvez : ${trouves.map((i) => i.nom).join(", ")}.` : el.vide || "Rien d'intéressant ici.",
  };
}

function interroger(etat, scenario, j, d) {
  const p = index(scenario).personnages.get(d.personnage);
  if (!p) refuser("introuvable", "Personnage inconnu.");
  if (!etat.pnj[p.id]) refuser("action_impossible", `${p.nom} est joué par un joueur : écrivez-lui plutôt.`);
  if (etat.pnj[p.id].lieu !== j.lieu) refuser("action_impossible", `${p.nom} n'est pas dans votre pièce.`);
  depenser(etat, j, "interroger", p.id);
  j.interrogatoire = { personnage: p.id, questionsRestantes: etat.regles.questions };
  if (!j.tourCourant.interroges.includes(p.id)) j.tourCourant.interroges.push(p.id);
  return { type: "interroger", personnage: p.id, questionsRestantes: etat.regles.questions, texte: `${p.nom} vous écoute.` };
}

function special(etat, scenario, j, d) {
  const a = index(scenario).personnages.get(j.personnage)?.actionSpeciale;
  if (!a) refuser("action_impossible", "Votre personnage n'a pas d'action spéciale.");
  if (j.specialRestant <= 0) refuser("action_impossible", "Action spéciale déjà utilisée.");
  const cible = d.cible == null ? null : texte(d.cible, 60, "Cible");
  depenser(etat, j, "special", cible);
  j.specialRestant -= 1;
  const ix = index(scenario);
  const nomCible = cible ? ix.elements.get(cible)?.nom || ix.lieux.get(cible)?.nom || ix.personnages.get(cible)?.nom || null : null;
  j.tourCourant.special.push(`Vous avez utilisé « ${a.nom} »${nomCible ? ` (${nomCible})` : ""}.`);
  return { type: "special", action: a.id, cible, texte: `${a.nom} : c'est fait.` };
}

/** Prépare une question : contrôles, décompte, cession éventuelle ; la réponse est demandée à l'IA par l'appelant. */
function question(etat, scenario, j, d) {
  const it = j.interrogatoire;
  const p = index(scenario).personnages.get(d.personnage);
  if (!p) refuser("introuvable", "Personnage inconnu.");
  if (!it || it.personnage !== p.id) refuser("action_impossible", `Interrogez d'abord ${p.nom} (1 action).`);
  if (it.questionsRestantes <= 0) refuser("action_impossible", `Plus de question pour cet interrogatoire de ${p.nom}.`);
  if (etat.pnj[p.id]?.lieu !== j.lieu) refuser("action_impossible", `${p.nom} n'est plus dans votre pièce.`);
  const q = texte(d.texte, LIMITES.questionMax, "Question");
  const indice = d.indice ? String(d.indice) : null;
  if (!q && !indice) refuser("requete_invalide", "Posez une question ou montrez un indice.");
  if (indice && !possede(j, indice)) refuser("action_impossible", "Vous n'avez pas cet indice.");
  it.questionsRestantes -= 1;
  const cle = `${p.id}|${j.compteId}`;
  const cede = (p.cache || []).filter((s) => indice && s.cedeSi?.indice === indice).map((s) => s.id);
  if (cede.length) etat.cedes[cle] = [...new Set([...(etat.cedes[cle] || []), ...cede])];
  const contexte = contextePersonnage(etat, scenario, p.id, j.compteId, { indice });
  const secours = p.secours || {};
  const repliTexte = (indice && secours.indices?.[indice]) || choisir(etat, secours.defaut?.length ? secours.defaut : ["…"]);
  return {
    resultat: { questionsRestantes: it.questionsRestantes },
    ia: {
      personnage: { id: p.id, nom: p.nom, caractere: p.caractere, secours: p.secours, garde: gardeDe(scenario, p.id) },
      contexte, question: q, indice, cede: cede.length > 0, repli: repliTexte,
    },
  };
}

/**
 * Données du contrôle de sortie (module ia) : motifs interdits du scénario et noms des coupables de toutes les variantes
 * (hors ce personnage : le tirage ne se devine pas à ce que l'IA s'interdit). Jamais envoyées au modèle.
 */
function gardeDe(scenario, pid) {
  return {
    interdits: scenario.garde?.interdits || [],
    coupables: coupablesPossibles(scenario).filter((c) => c !== pid).map((c) => nomDe(scenario, c)),
    noms: scenario.personnages.map((x) => x.nom),
  };
}

/** Enregistre la réponse d'un personnage (mémoire de l'échange avec ce joueur) et renvoie `{ texte, cede }`. */
export function noterReponse(etat, scenario, compteId, attente, reponse) {
  const j = etat.joueurs[compteId];
  const texteReponse = String(reponse?.texte || attente.repli).slice(0, 1200);
  const cle = `${attente.personnage.id}|${compteId}`;
  const ind = attente.indice ? index(scenario).indices.get(attente.indice) : null;
  const m = (etat.memoires[cle] ||= []);
  m.push({ tour: etat.tour, question: court(attente.question), indice: ind?.nom ?? null, reponse: court(texteReponse) });
  if (m.length > MEMOIRE_MAX) m.splice(0, m.length - MEMOIRE_MAX);
  if (j) {
    const bout = `${attente.personnage.nom} : « ${court(texteReponse, 200)} »`;
    j.tourCourant.appris.push(attente.cede ? `${bout} (il ou elle a cédé devant ${ind?.nom ?? "l'indice"})` : bout);
  }
  return { texte: texteReponse, ...(attente.cede ? { cede: true } : {}), ...(reponse?.avis ? { avis: String(reponse.avis) } : {}) };
}

function echangerIndice(etat, scenario, j, d, donner) {
  const a = etat.joueurs[d.a];
  if (!a || a.parti) refuser("introuvable", "Joueur inconnu.");
  if (a.compteId === j.compteId) refuser("requete_invalide", "Choisissez un autre joueur.");
  const i = j.indices.findIndex((x) => x.id === d.indice);
  if (i < 0) refuser("action_impossible", "Vous n'avez pas cet indice.");
  if (donner) j.indices.splice(i, 1);
  if (!possede(a, d.indice)) a.indices.push({ id: d.indice, origine: donner ? "donne" : "montre", tour: etat.tour, de: j.compteId });
  const nom = index(scenario).indices.get(d.indice)?.nom ?? d.indice;
  a.tourCourant.appris.push(`${j.identite && !j.parti ? nomComplet(j.identite) : pseudoDe(j)} vous a ${donner ? "donné" : "montré"} : ${nom}.`);
  return { indice: d.indice, a: a.compteId, donne: donner };
}

function envoyerMessage(etat, j, d, maintenant) {
  const a = etat.joueurs[d.a];
  if (!a) refuser("introuvable", "Joueur inconnu.");
  if (a.parti) refuser("action_impossible", "Ce joueur a quitté la partie.");
  if (a.compteId === j.compteId) refuser("requete_invalide", "Choisissez un autre joueur.");
  const t = texte(d.texte, LIMITES.messageMax, "Message");
  if (!t) refuser("requete_invalide", "Message vide.");
  const message = { id: `m${++etat.compteurMessages}`, de: j.compteId, a: a.compteId, texte: t, le: maintenant, tour: etat.tour, lu: false };
  etat.messages.push(message);
  const { lu, ...publie } = message;
  return publie;
}

/** Conversations du joueur et messages échangés avec `avec` (marqués lus). */
export function lireMessages(etat, compteId, avec) {
  const moi = etat.joueurs[compteId];
  if (!moi) refuser("interdit", "Vous ne participez pas à cette partie.");
  const miens = etat.messages.filter((m) => m.de === compteId || m.a === compteId);
  const conversations = [];
  for (const c of etat.ordre) {
    if (c === compteId) continue;
    const fil = miens.filter((m) => m.de === c || m.a === c);
    if (!fil.length) continue;
    const dernier = fil[fil.length - 1];
    conversations.push({
      compteId: c, pseudo: pseudoDe(etat.joueurs[c]),
      nonLus: fil.filter((m) => m.a === compteId && !m.lu).length,
      dernier: { texte: court(dernier.texte, 120), le: dernier.le, deMoi: dernier.de === compteId },
    });
  }
  let messages = [];
  if (avec && avec !== compteId) {
    const fil = miens.filter((m) => m.de === avec || m.a === avec);
    for (const m of fil) if (m.a === compteId) m.lu = true;
    messages = fil.map(({ lu, ...m }) => m);
    const c = conversations.find((x) => x.compteId === avec);
    if (c) c.nonLus = 0;
  }
  return { conversations, messages };
}

/** Vote : une réponse par crime (`crimes`), ou `{ coupable, justification }` pour un scénario à un crime. */
function voter(etat, scenario, j, d, maintenant) {
  if (etat.phase !== "vote") refuser("action_impossible", "Le vote s'ouvre au dernier tour.");
  const crimes = crimesTires(scenario);
  const plusieurs = crimes.length > 1;
  let demande = d.crimes;
  if (demande == null) {
    if (plusieurs) refuser("requete_invalide", "Répondez à chaque question.");
    demande = { [crimes[0].id]: { coupable: d.coupable, justification: d.justification } };
  }
  if (typeof demande !== "object" || Array.isArray(demande)) refuser("requete_invalide", "Répondez à chaque question.");
  const reponses = {};
  for (const c of crimes) {
    const r = demande[c.id];
    if (!r || typeof r !== "object") refuser("requete_invalide", `Répondez à la question « ${c.question} ».`);
    if (!index(scenario).personnages.has(r.coupable)) refuser("requete_invalide", plusieurs ? `Désignez un personnage pour « ${c.question} ».` : "Désignez un personnage du scénario.");
    const justification = texte(r.justification, LIMITES.justificationMax, "Justification");
    if (!justification) refuser("requete_invalide", plusieurs ? `Expliquez votre choix pour « ${c.question} ».` : "Expliquez votre choix en une à trois phrases.");
    reponses[c.id] = { coupable: r.coupable, justification };
  }
  etat.votes[j.compteId] = { crimes: reponses, le: maintenant };
  return formeDuVote(scenario, etat.votes[j.compteId]);
}


/**
 * Applique une demande d'un joueur. `demande` = corps de la route + `route` :
 * "actions" ({ type, lieu | element | personnage | cible }), "questions", "donner", "montrer", "messages", "vote".
 * @returns {{ resultat: object, ia?: object }} ; `ia` : question à poser au personnage (puis `noterReponse`).
 */
export function agir(etat, scenario, compteId, demande, maintenant = Date.now()) {
  const d = demande || {};
  const j = joueurEnJeu(etat, compteId);
  switch (d.route ?? "actions") {
    case "actions":
      switch (d.type) {
        case "deplacer": return { resultat: deplacer(etat, scenario, j, d) };
        case "fouiller": return { resultat: fouiller(etat, scenario, j, d) };
        case "interroger": return { resultat: interroger(etat, scenario, j, d) };
        case "special": return { resultat: special(etat, scenario, j, d) };
        default: return refuser("requete_invalide", "Action inconnue.");
      }
    case "questions": return question(etat, scenario, j, d);
    case "donner": return { resultat: echangerIndice(etat, scenario, j, d, true) };
    case "montrer": return { resultat: echangerIndice(etat, scenario, j, d, false) };
    case "messages": return { resultat: { message: envoyerMessage(etat, j, d, maintenant) } };
    case "vote": return { resultat: { vote: voter(etat, scenario, j, d, maintenant) } };
    default: return refuser("requete_invalide", "Demande inconnue.");
  }
}

/** Le joueur quitte la partie (compte supprimé) : « Joueur parti », personnage conservé, plus rien ne lui est adressé. */
export function quitter(etat, compteId) {
  const j = etat.joueurs[compteId];
  if (!j || j.parti) return false;
  j.parti = true;
  j.interrogatoire = null;
  j.actions = 0;
  delete etat.votes[compteId];
  return true;
}
