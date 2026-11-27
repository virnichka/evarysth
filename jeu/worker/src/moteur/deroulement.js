// Déroulement d'une partie autour du moteur pur : chargement / enregistrement de l'état, appels à l'IA (questions,
// récits, révélation, jugement), finale, mise à jour de D1 et point d'appel des alertes. Sans import Cloudflare :
// le Durable Object (partie.js) fournit le stockage et l'alarme ; les tests fournissent un stockage en mémoire.
//
// Deux temps : `echoir` (synchrone) applique les tours échus et la clôture, et met en attente le travail de l'IA
// (récits, révélation) ; `travailler` (asynchrone, un seul à la fois) l'exécute, de préférence depuis l'alarme du
// Durable Object plutôt que pendant la requête d'un joueur.
import { personnaliser } from "./identites.js";
import { projeter, crimesTires } from "./verites.js";
import { creerEtat } from "./etat.js";
import { agir as agirMoteur, noterReponse, lireMessages, quitter } from "./actions.js";
import { avancerTour, noterRecit } from "./tours.js";
import { vueJoueur, journalJoueur } from "./vue.js";
import { reveler, tousOntVote, cloturer, POINTS } from "./revelation.js";
import { contexteJugement, contexteRevelation } from "./contextes.js";
import { ErreurJeu, joueursActifs, pseudoDe } from "./commun.js";

export const RECITS_EN_PARALLELE = 4;

const enErreur = (e) => {
  if (e instanceof ErreurJeu) return { erreur: { code: e.code, message: e.message } };
  throw e;
};
const recitDeSecours = (ctx) => [...(ctx.faits || [])].join(" ") || "La nuit passe sans bruit.";
const journaliser = (quoi) => (e) => console.error(quoi, e?.message || e);

/** Graine imprévisible (32 bits) pour le hasard de la partie. */
export const graineAleatoire = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** Applique `fn` à chaque élément, au plus `n` à la fois. */
async function parLots(liste, n, fn) {
  const res = new Array(liste.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, liste.length) }, async () => {
    while (i < liste.length) { const k = i++; res[k] = await fn(liste[k]); }
  }));
  return res;
}

export class Deroulement {
  /**
   * @param o.stock { lire(cle) → objet | null, ecrire(cle, objet) } (synchrone : aucune autre requête ne s'intercale)
   * @param o.ia objet du module ia (repondre, raconter, juger)
   * @param o.db liaison D1 facultative (échéance et état de la partie)
   * @param o.apresTour async (partie, recits) → void (lot F)
   * @param o.programmer async (ms | null) → void : alarme du Durable Object. Absent (tests) : le travail de l'IA
   *   est fait tout de suite, dans la requête.
   * @param o.horloge () → ms
   */
  constructor({ stock, ia, db = null, apresTour = async () => {}, programmer = null, horloge = () => Date.now() }) {
    Object.assign(this, { stock, ia, db, apresTour, programmer, horloge });
    this.file = Promise.resolve();
  }

  /** Exécute `fn` après le travail déjà lancé (un seul `travailler` à la fois). */
  enFile(fn) {
    const p = this.file.then(fn, fn);
    this.file = p.catch(() => {});
    return p;
  }

  charger() {
    const etat = this.stock.lire("etat");
    if (!etat) throw new ErreurJeu("introuvable", "Cette partie n'a pas encore commencé.");
    // Une partie d'avant les crimes multiples garde son scénario écrit : projeté ici (crime `principal`).
    return { etat, scenario: this.scenario ??= projeter(this.stock.lire("scenario"), etat.tirage) };
  }
  enregistrer(etat) { this.stock.ecrire("etat", etat); }

  /** Idempotent : une partie déjà initialisée renvoie son échéance. */
  async initialiser({ partie, scenario, joueurs, reglages, maintenant, graine }) {
    const deja = this.stock.lire("etat");
    if (deja) return { prochainTourLe: deja.prochainTourLe };
    try {
      const g = graine ?? graineAleatoire(), options = { partie, maintenant: maintenant ?? this.horloge() };
      // Tirage des variantes et attribution d'abord (indépendants des textes), puis scénario projeté sur le tirage et
      // personnalisé aux identités des joueurs, état recréé dessus avec la même graine : même partie, textes de la partie.
      const brouillon = creerEtat(scenario, reglages, joueurs, g, options);
      scenario = personnaliser(projeter(scenario, brouillon.tirage), joueurs.map((j) => ({ personnage: brouillon.joueurs[j.compteId].personnage, identite: j.identite })));
      const etat = creerEtat(scenario, reglages, joueurs, g, options);
      this.stock.ecrire("scenario", scenario);
      this.scenario = scenario;
      this.enregistrer(etat);
      await this.programmerSuite(etat);
      return { prochainTourLe: etat.prochainTourLe };
    } catch (e) { return enErreur(e); }
  }

  /** Tours échus et clôture (synchrone) ; renvoie vrai s'il reste du travail pour l'IA. */
  echoir(maintenant = this.horloge()) {
    const { etat, scenario } = this.charger();
    let change = false;
    for (let i = 0; i < 8 && etat.etat === "en_cours" && etat.phase !== "cloture"; i++) {
      if (etat.prochainTourLe == null || maintenant < etat.prochainTourLe) break;
      if (etat.tour >= etat.nbTours) { cloturer(etat); change = true; break; }
      const tour = etat.tour;
      const { contextes } = avancerTour(etat, scenario, maintenant);
      (etat.recitsEnAttente ||= []).push({ tour, contextes });
      change = true;
    }
    if (change) this.enregistrer(etat);
    return aFaire(etat);
  }

  /** Après une requête de joueur : le travail de l'IA part dans l'alarme (ou tout de suite sans alarme). */
  async planifier(attente) {
    if (!attente) return;
    if (this.programmer) await this.programmer(this.horloge());
    else await this.enFile(() => this.travailler());
  }

  async vue(compteId) {
    try {
      await this.planifier(this.echoir());
      const { etat, scenario } = this.charger();
      return vueJoueur(etat, scenario, compteId);
    } catch (e) { return enErreur(e); }
  }

  async journal(compteId) {
    try {
      await this.planifier(this.echoir());
      const { etat } = this.charger();
      const r = journalJoueur(etat, compteId);
      this.enregistrer(etat);
      return r;
    } catch (e) { return enErreur(e); }
  }

  /** Réservé à l'administration et aux tests : jamais exposé à un joueur (contient la vérité). */
  exporter() {
    const etat = this.stock.lire("etat");
    return { etat, scenarioId: etat?.scenarioId ?? null };
  }

  /** Compte supprimé : « Joueur parti », personnage conservé, ne compte plus pour le vote ni pour les récits. */
  async quitter(compteId) {
    try {
      const { etat } = this.charger();
      if (!quitter(etat, compteId)) return { parti: !!etat.joueurs[compteId]?.parti };
      if (etat.phase === "vote" && tousOntVote(etat)) cloturer(etat);
      this.enregistrer(etat);
      await this.planifier(aFaire(etat));
      return { parti: true };
    } catch (e) { return enErreur(e); }
  }

  /** `demande` = `{ route, … }` (corps de la route de jeu). Réponse : celle de la route, ou `{ erreur }`. */
  async agir(compteId, demande = {}) {
    try {
      await this.planifier(this.echoir());
      const route = demande.route ?? "actions";
      if (route === "lire_messages" || route === "revelation") {
        const { etat } = this.charger();
        if (!etat.joueurs[compteId]) throw new ErreurJeu("interdit", "Vous ne participez pas à cette partie.");
        if (route === "revelation") {
          if (!etat.revelation) throw new ErreurJeu("interdit", "La révélation n'est pas encore ouverte.");
          return etat.revelation;
        }
        const r = lireMessages(etat, compteId, demande.avec);
        this.enregistrer(etat);
        return r;
      }

      const { etat, scenario } = this.charger();
      const { resultat, ia } = agirMoteur(etat, scenario, compteId, demande, this.horloge());
      const cloture = route === "vote" && tousOntVote(etat) && cloturer(etat);
      this.enregistrer(etat);

      if (ia) {
        let reponse = null;
        try {
          reponse = await this.ia.repondre(ia.personnage, ia.contexte, ia.question);
        } catch (e) { journaliser("ia.repondre")(e); }
        const apres = this.charger();
        const r = noterReponse(apres.etat, apres.scenario, compteId, ia, reponse);
        this.enregistrer(apres.etat);
        return { reponse: r, questionsRestantes: resultat.questionsRestantes, vue: vueJoueur(apres.etat, apres.scenario, compteId) };
      }

      if (cloture) await this.planifier(true);
      const fin = this.charger();
      const vue = vueJoueur(fin.etat, fin.scenario, compteId);
      if (route === "actions") return { resultat, vue };
      if (route === "donner" || route === "montrer") return { vue };
      return resultat;
    } catch (e) { return enErreur(e); }
  }

  /** Tâche planifiée (filet de secours) : tours échus puis travail de l'IA. Renvoie la prochaine échéance ou null. */
  async avancer(maintenant = this.horloge()) {
    try {
      this.echoir(maintenant);
      await this.enFile(() => this.travailler());
      const { etat } = this.charger();
      return etat.etat === "en_cours" ? etat.prochainTourLe : null;
    } catch (e) {
      if (e instanceof ErreurJeu) return null;
      throw e;
    }
  }

  /**
   * L'hôte (ou l'admin) fait passer la partie au tour suivant sans attendre : l'échéance du tour devient `maintenant`,
   * puis comme `avancer` (au dernier tour, le vote est clos). Récits et révélation partent dans l'alarme.
   */
  async forcer(maintenant = this.horloge()) {
    try {
      const { etat } = this.charger();
      if (etat.etat !== "en_cours") throw new ErreurJeu("action_impossible", "La partie est terminée.");
      if (etat.phase === "cloture") throw new ErreurJeu("action_impossible", "Les votes sont clos : la vérité s'écrit.");
      etat.prochainTourLe = maintenant;
      this.enregistrer(etat);
      await this.planifier(this.echoir(maintenant));
      const fin = this.charger().etat;
      await this.majD1(fin);
      return { tour: fin.tour, phase: fin.phase, etat: fin.etat, prochainTourLe: fin.prochainTourLe };
    } catch (e) { return enErreur(e); }
  }

  /** Alarme du Durable Object : même chose que `avancer`, à l'heure exacte. */
  alarme() { return this.avancer(this.horloge()); }

  /** Exécute le travail en attente : récits (en parallèle), alertes, finale ; puis programme l'alarme suivante. */
  async travailler() {
    for (;;) {
      const { etat } = this.charger();
      const lot = etat.recitsEnAttente?.[0];
      if (!lot) break;
      const entrees = Object.entries(lot.contextes);
      const recits = await parLots(entrees, RECITS_EN_PARALLELE, async ([compteId, ctx]) => {
        let texte;
        try { texte = (await this.ia.raconter("recit", ctx))?.texte; } catch (e) { journaliser("ia.raconter")(e); }
        return { compteId, pseudo: ctx.joueur.pseudo, tour: lot.tour, texte: String(texte || recitDeSecours(ctx)) };
      });
      const apres = this.charger().etat;
      const actifs = recits.filter((r) => apres.joueurs[r.compteId] && !apres.joueurs[r.compteId].parti);
      for (const r of actifs) noterRecit(apres, r.compteId, r.tour, r.texte);
      apres.recitsEnAttente = (apres.recitsEnAttente || []).filter((x) => x.tour !== lot.tour);
      this.enregistrer(apres);
      await this.majD1(apres);
      await this.alerter(apres, actifs);
    }
    const { etat } = this.charger();
    if (etat.phase === "cloture" && !etat.revelation) await this.finale(this.horloge());
    await this.programmerSuite(this.charger().etat);
  }

  async programmerSuite(etat) {
    if (!this.programmer) return;
    try { await this.programmer(etat.etat === "en_cours" ? etat.prochainTourLe : null); } catch (e) { journaliser("alarme")(e); }
  }

  async finale(maintenant) {
    const { etat, scenario } = this.charger();
    if (etat.revelation) return;
    const actifs = joueursActifs(etat);
    const juger = async (c, sujet, crime) => {
      try { return Number((await this.ia.juger(contexteJugement(etat, scenario, c, sujet, crime)))?.note) || 0; } catch (e) { journaliser("ia.juger")(e); return 0; }
    };
    const notes = {}, objectifs = {};
    await parLots(actifs, RECITS_EN_PARALLELE, async (j) => {
      if (etat.votes[j.compteId]) {
        notes[j.compteId] = {};
        for (const c of crimesTires(scenario)) notes[j.compteId][c.id] = await juger(j.compteId, "justification", c.id);
      }
      objectifs[j.compteId] = (await juger(j.compteId, "objectif")) * 2 >= POINTS.noteMax;
    });
    let commentaire = "";
    try {
      commentaire = (await this.ia.raconter("revelation", contexteRevelation(etat, scenario)))?.texte || "";
    } catch (e) { journaliser("ia.raconter revelation")(e); }
    const fin = this.charger().etat;
    if (fin.revelation) return;
    fin.revelation = reveler(fin, scenario, { commentaire, notes, objectifs });
    fin.phase = "revelation";
    fin.etat = "finie";
    fin.finiLe = maintenant;
    fin.prochainTourLe = null;
    this.enregistrer(fin);
    await this.majD1(fin);
    await this.alerter(fin, []);
  }

  async majD1(etat) {
    if (!this.db || !etat.partieId) return;
    try {
      if (etat.etat === "finie") {
        await this.db.prepare("UPDATE parties SET etat = 'finie', fini_le = ?2, prochain_tour_le = NULL WHERE id = ?1 AND etat = 'en_cours'").bind(etat.partieId, etat.finiLe).run();
      } else {
        await this.db.prepare("UPDATE parties SET prochain_tour_le = ?2 WHERE id = ?1").bind(etat.partieId, etat.prochainTourLe).run();
      }
    } catch (e) { journaliser("maj parties")(e); }
  }

  async alerter(etat, recits) {
    const partie = { id: etat.partieId, titre: etat.titre, etat: etat.etat, phase: etat.phase, tour: etat.tour, nbTours: etat.nbTours, prochainTourLe: etat.prochainTourLe,
      joueurs: etat.ordre.map((c) => ({ compteId: c, pseudo: pseudoDe(etat.joueurs[c]), parti: etat.joueurs[c].parti })) };
    try { await this.apresTour(partie, recits); } catch (e) { journaliser("apresTour")(e); }
  }
}

const aFaire = (etat) => !!etat.recitsEnAttente?.length || (etat.phase === "cloture" && !etat.revelation);
