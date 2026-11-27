// Déroulement d'une partie autour du moteur pur : chargement / enregistrement de l'état, appels à l'IA (questions,
// récits, révélation, jugement), finale, mise à jour de D1 et point d'appel des alertes. Sans import Cloudflare :
// le Durable Object (partie.js) fournit le stockage ; les tests fournissent un stockage en mémoire.
import { creerEtat } from "./etat.js";
import { agir as agirMoteur, noterReponse, lireMessages } from "./actions.js";
import { avancerTour, noterRecit } from "./tours.js";
import { vueJoueur, journalJoueur } from "./vue.js";
import { reveler, tousOntVote, POINTS } from "./revelation.js";
import { contexteJugement, contexteRevelation } from "./contextes.js";
import { ErreurJeu, joueursActifs, pseudoDe } from "./commun.js";

const enErreur = (e) => {
  if (e instanceof ErreurJeu) return { erreur: { code: e.code, message: e.message } };
  throw e;
};
const recitDeSecours = (ctx) => [...(ctx.faits || [])].join(" ") || "La nuit passe sans bruit.";

export class Deroulement {
  /**
   * @param o.stock { lire(cle) → objet | null, ecrire(cle, objet) } (synchrone : aucune autre requête ne s'intercale)
   * @param o.ia objet du module ia (repondre, raconter, juger)
   * @param o.db liaison D1 facultative (joueurs partis, échéance et état de la partie)
   * @param o.apresTour async (partie, recits) → void (lot F)
   * @param o.horloge () → ms
   */
  constructor({ stock, ia, db = null, apresTour = async () => {}, horloge = () => Date.now() }) {
    Object.assign(this, { stock, ia, db, apresTour, horloge });
    this.file = Promise.resolve();
  }

  /** Exécute `fn` après les avancées déjà lancées (une seule avancée ou finale à la fois). */
  enFile(fn) {
    const p = this.file.then(fn, fn);
    this.file = p.catch(() => {});
    return p;
  }

  charger() {
    const etat = this.stock.lire("etat");
    if (!etat) throw new ErreurJeu("introuvable", "Cette partie n'a pas encore commencé.");
    return { etat, scenario: this.scenario ??= this.stock.lire("scenario") };
  }
  enregistrer(etat) { this.stock.ecrire("etat", etat); }

  async initialiser({ partie, scenario, joueurs, reglages, maintenant, graine }) {
    if (this.stock.lire("etat")) return enErreur(new ErreurJeu("partie_lancee", "La partie est déjà lancée."));
    try {
      const etat = creerEtat(scenario, reglages, joueurs, graine ?? `${partie?.id}|${maintenant}`, { partie, maintenant: maintenant ?? this.horloge() });
      this.stock.ecrire("scenario", scenario);
      this.scenario = scenario;
      this.enregistrer(etat);
      return { prochainTourLe: etat.prochainTourLe };
    } catch (e) { return enErreur(e); }
  }

  /** Avance tant que l'échéance est passée (précision en Soirée quand un joueur ouvre la vue). */
  async rattraper() {
    for (let i = 0; i < 8; i++) {
      const { etat } = this.charger();
      if (etat.etat !== "en_cours" || etat.prochainTourLe == null || this.horloge() < etat.prochainTourLe) return;
      await this.avancer(this.horloge());
    }
  }

  async vue(compteId) {
    try {
      await this.rattraper();
      const { etat, scenario } = this.charger();
      return vueJoueur(etat, scenario, compteId);
    } catch (e) { return enErreur(e); }
  }

  async journal(compteId) {
    try {
      const { etat } = this.charger();
      const r = journalJoueur(etat, compteId);
      this.enregistrer(etat);
      return r;
    } catch (e) { return enErreur(e); }
  }

  exporter() {
    return { etat: this.stock.lire("etat"), scenarioId: this.stock.lire("etat")?.scenarioId ?? null };
  }

  /** `demande` = `{ route, … }` (corps de la route de jeu). Réponse : celle de la route, ou `{ erreur }`. */
  async agir(compteId, demande = {}) {
    try {
      await this.rattraper();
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
      const maintenant = this.horloge();
      const { resultat, ia } = agirMoteur(etat, scenario, compteId, demande, maintenant);
      this.enregistrer(etat);

      if (ia) {
        let reponse = null;
        try {
          reponse = await this.ia.repondre(ia.personnage, ia.contexte, ia.question);
        } catch (e) {
          console.error("ia.repondre", e?.message || e);
        }
        const apres = this.charger();
        const r = noterReponse(apres.etat, apres.scenario, compteId, ia, reponse);
        this.enregistrer(apres.etat);
        return { reponse: r, questionsRestantes: resultat.questionsRestantes, vue: vueJoueur(apres.etat, apres.scenario, compteId) };
      }

      if (route === "vote" && tousOntVote(etat)) await this.enFile(() => this.finale(this.horloge()));
      const fin = this.charger();
      const vue = vueJoueur(fin.etat, fin.scenario, compteId);
      if (route === "actions") return { resultat, vue };
      if (route === "donner" || route === "montrer") return { vue };
      return resultat;
    } catch (e) { return enErreur(e); }
  }

  /** Échéance passée : tour suivant (récits, alertes) ou finale. Renvoie la prochaine échéance ou null. */
  avancer(maintenant = this.horloge()) {
    return this.enFile(async () => {
      const { etat } = this.charger();
      if (etat.etat !== "en_cours") return null;
      if (etat.prochainTourLe != null && maintenant < etat.prochainTourLe) return etat.prochainTourLe;
      await this.noterPartis();
      if (etat.tour >= etat.nbTours) {
        await this.finale(maintenant);
        return null;
      }
      return this.tourSuivant(maintenant);
    });
  }

  async tourSuivant(maintenant) {
    const { etat, scenario } = this.charger();
    const { contextes } = avancerTour(etat, scenario, maintenant);
    this.enregistrer(etat);
    const tour = etat.tour - 1;
    const recits = [];
    for (const [compteId, ctx] of Object.entries(contextes)) {
      let texte;
      try {
        texte = (await this.ia.raconter("recit", ctx))?.texte;
      } catch (e) {
        console.error("ia.raconter", e?.message || e);
      }
      texte = String(texte || recitDeSecours(ctx));
      recits.push({ compteId, pseudo: ctx.joueur.pseudo, tour, texte });
    }
    const apres = this.charger().etat;
    for (const r of recits) noterRecit(apres, r.compteId, tour, r.texte);
    this.enregistrer(apres);
    await this.majD1(apres);
    await this.alerter(apres, recits);
    return apres.prochainTourLe;
  }

  async finale(maintenant) {
    const { etat, scenario } = this.charger();
    if (etat.revelation) return;
    const notes = {}, objectifs = {};
    for (const j of joueursActifs(etat)) {
      if (etat.votes[j.compteId]) {
        try {
          notes[j.compteId] = (await this.ia.juger(contexteJugement(etat, scenario, j.compteId, "justification")))?.note ?? 0;
        } catch (e) { console.error("ia.juger", e?.message || e); notes[j.compteId] = 0; }
      }
      try {
        const n = (await this.ia.juger(contexteJugement(etat, scenario, j.compteId, "objectif")))?.note ?? 0;
        objectifs[j.compteId] = n * 2 >= POINTS.noteMax;
      } catch { objectifs[j.compteId] = false; }
    }
    let commentaire = "";
    try {
      commentaire = (await this.ia.raconter("revelation", contexteRevelation(etat, scenario)))?.texte || "";
    } catch (e) { console.error("ia.raconter revelation", e?.message || e); }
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

  /** Comptes supprimés (plus de participation dans D1) : « Joueur parti », personnage conservé. */
  async noterPartis() {
    if (!this.db) return;
    const { etat } = this.charger();
    if (!etat.partieId) return;
    try {
      const { results } = await this.db.prepare("SELECT compte_id FROM participations WHERE partie_id = ?1 AND exclu = 0").bind(etat.partieId).all();
      const presents = new Set(results.map((r) => r.compte_id));
      let change = false;
      for (const c of etat.ordre) if (!presents.has(c) && !etat.joueurs[c].parti) { etat.joueurs[c].parti = true; change = true; }
      if (change) this.enregistrer(etat);
    } catch (e) { console.error("participations", e?.message || e); }
  }

  async majD1(etat) {
    if (!this.db || !etat.partieId) return;
    try {
      if (etat.etat === "finie") {
        await this.db.prepare("UPDATE parties SET etat = 'finie', fini_le = ?2, prochain_tour_le = NULL WHERE id = ?1 AND etat = 'en_cours'").bind(etat.partieId, etat.finiLe).run();
      } else {
        await this.db.prepare("UPDATE parties SET prochain_tour_le = ?2 WHERE id = ?1").bind(etat.partieId, etat.prochainTourLe).run();
      }
    } catch (e) { console.error("maj parties", e?.message || e); }
  }

  async alerter(etat, recits) {
    const partie = { id: etat.partieId, titre: etat.titre, etat: etat.etat, phase: etat.phase, tour: etat.tour, nbTours: etat.nbTours, prochainTourLe: etat.prochainTourLe,
      joueurs: etat.ordre.map((c) => ({ compteId: c, pseudo: pseudoDe(etat.joueurs[c]), parti: etat.joueurs[c].parti })) };
    try { await this.apresTour(partie, recits); } catch (e) { console.error("apresTour", e?.message || e); }
  }
}
