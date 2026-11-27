// Plafonds et consommation d'IA (lot C), table D1 `ia_usage` (une ligne par jour, partie, compte et fournisseur).
// Jour UTC, comme la remise à zéro du quota gratuit de Workers AI. Sans base (tests unitaires), rien n'est plafonné.

/** Valeurs par défaut, remplaçables par les variables du Worker (wrangler.toml). */
export const PLAFONDS = Object.freeze({
  joueurParPartie: 40, // questions par joueur, par partie et par jour (IA_PLAFOND_JOUEUR)
  partie: 300,         // questions par partie et par jour (IA_PLAFOND_PARTIE)
  neuronesJour: 8000,  // neurones Workers AI estimés par jour, sous les 10 000 gratuits (IA_PLAFOND_NEURONES)
  appelsJour: 2000,    // appels par jour, tous fournisseurs (IA_PLAFOND_APPELS)
  delaiMs: 12000,      // délai maximal d'un appel (IA_DELAI_MS)
});
const VARIABLES = { joueurParPartie: "IA_PLAFOND_JOUEUR", partie: "IA_PLAFOND_PARTIE", neuronesJour: "IA_PLAFOND_NEURONES", appelsJour: "IA_PLAFOND_APPELS", delaiMs: "IA_DELAI_MS" };

export function plafonds(env = {}) {
  const r = {};
  for (const [cle, v] of Object.entries(PLAFONDS)) {
    const n = Number(env[VARIABLES[cle]]);
    r[cle] = Number.isFinite(n) && n >= 0 && env[VARIABLES[cle]] !== "" && env[VARIABLES[cle]] != null ? n : v;
  }
  return r;
}

export const jourUTC = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);

export const AVIS_FATIGUE = "Les personnages sont fatigués ce soir : ils répondent du bout des lèvres. Leur verve revient demain (le jeu continue sans eux).";

/**
 * @param db liaison D1 (ou null)
 * @param p plafonds (voir `plafonds`)
 * @param horloge () → ms
 */
export function compteur(db, p = PLAFONDS, horloge = () => Date.now()) {
  return {
    /** `{ ok }` ou `{ ok: false, raison }` ; seules les questions (type « personnage ») ont des plafonds par joueur et par partie. */
    async autoriser({ type, partie = "", compte = "" }) {
      if (!db) return { ok: true };
      const r = await db.prepare(
        `SELECT COALESCE(SUM(CASE WHEN partie_id = ?1 AND compte_id = ?2 AND fournisseur <> 'secours' THEN appels END), 0) AS joueur,
                COALESCE(SUM(CASE WHEN partie_id = ?1 AND compte_id <> '' AND fournisseur <> 'secours' THEN appels END), 0) AS partie,
                COALESCE(SUM(CASE WHEN fournisseur = 'workers-ai' THEN cout_estime END), 0) AS neurones,
                COALESCE(SUM(CASE WHEN fournisseur <> 'secours' THEN appels END), 0) AS appels
         FROM ia_usage WHERE jour = ?3`,
      ).bind(partie || "", compte || "", jourUTC(horloge())).first();
      if (r.neurones >= p.neuronesJour) return { ok: false, raison: "neurones" };
      if (r.appels >= p.appelsJour) return { ok: false, raison: "appels" };
      if (type === "personnage" && partie && r.partie >= p.partie) return { ok: false, raison: "partie" };
      if (type === "personnage" && compte && r.joueur >= p.joueurParPartie) return { ok: false, raison: "joueur" };
      return { ok: true };
    },
    /** Ajoute un appel au compte du jour (`fournisseur: "secours"` : réponse de secours servie à la place). */
    async noter({ partie = "", compte = "", fournisseur, jetonsEntree = 0, jetonsSortie = 0, cout = 0 }) {
      if (!db) return;
      await db.prepare(
        `INSERT INTO ia_usage (jour, partie_id, compte_id, fournisseur, appels, jetons_entree, jetons_sortie, cout_estime)
         VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7)
         ON CONFLICT (jour, partie_id, compte_id, fournisseur) DO UPDATE SET appels = appels + 1,
           jetons_entree = jetons_entree + excluded.jetons_entree, jetons_sortie = jetons_sortie + excluded.jetons_sortie,
           cout_estime = cout_estime + excluded.cout_estime`,
      ).bind(jourUTC(horloge()), partie || "", compte || "", fournisseur, Math.round(jetonsEntree), Math.round(jetonsSortie), cout).run();
    },
  };
}

/** Prix Workers AI au-delà du quota gratuit : 0,011 $ les 1 000 neurones (≈ 0,0000105 € le neurone, à titre indicatif). */
const EUROS_PAR_NEURONE = 0.0000105;
const arrondi = (x) => Math.round(x * 10000) / 10000;

/** Bilan du jour pour la page d'administration (`GET /api/admin/ia`). */
export async function bilan(db, env = {}, horloge = () => Date.now()) {
  const jour = jourUTC(horloge());
  const lignes = db
    ? (await db.prepare(
      `SELECT fournisseur, SUM(appels) AS appels, SUM(jetons_entree) AS jetonsEntree, SUM(jetons_sortie) AS jetonsSortie,
              SUM(cout_estime) AS cout, COUNT(DISTINCT CASE WHEN partie_id <> '' THEN partie_id END) AS parties
       FROM ia_usage WHERE jour = ?1 GROUP BY fournisseur ORDER BY fournisseur`,
    ).bind(jour).all()).results || []
    : [];
  const parFournisseur = {};
  for (const l of lignes) {
    const unite = l.fournisseur === "workers-ai" ? "neurones" : l.fournisseur === "secours" || l.fournisseur === "simulee" ? "aucune" : "euros";
    parFournisseur[l.fournisseur] = {
      appels: l.appels, jetonsEntree: l.jetonsEntree, jetonsSortie: l.jetonsSortie, parties: l.parties,
      neurones: unite === "neurones" ? Math.round(l.cout * 10) / 10 : 0,
      coutEstime: arrondi(unite === "neurones" ? l.cout * EUROS_PAR_NEURONE : unite === "euros" ? l.cout : 0),
    };
  }
  const lignesF = Object.entries(parFournisseur);
  return {
    jour,
    fournisseur: env.IA_FOURNISSEUR || "workers-ai",
    modele: env.IA_MODELE || null,
    appels: lignesF.filter(([f]) => f !== "secours").reduce((s, [, l]) => s + l.appels, 0),
    secours: parFournisseur.secours?.appels || 0,
    neurones: parFournisseur["workers-ai"]?.neurones || 0,
    coutEstime: arrondi(lignesF.reduce((s, [, l]) => s + l.coutEstime, 0)),
    plafonds: plafonds(env),
    parFournisseur,
  };
}
