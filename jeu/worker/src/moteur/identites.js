// Identités réelles des joueurs (docs/scenario.md, « Identités des joueurs ») : repères des textes remplacés par l'identité
// de la partie. Fonctions pures : le scénario personnalisé est calculé une fois au lancement et rangé avec la partie.
import { REPERE } from "../../../site/commun/contrat.js";

/** « Paul Martin », ou « Paul » sans nom de famille. */
export const nomComplet = (i) => [i?.prenom, i?.nom].filter(Boolean).join(" ");

/** Identité par défaut d'un personnage : `identite` du scénario, sinon son nom seul (genre inconnu). */
export function identiteParDefaut(p) {
  if (p.identite) return { prenom: p.identite.prenom, nom: p.identite.nom || "", genre: p.identite.genre, complet: p.nom };
  return { prenom: String(p.nom).split(" ")[0], nom: "", genre: null, complet: p.nom };
}

/** Table id → identité { prenom, nom, genre, complet } ; `joues` : Map id → identité du joueur qui incarne ce rôle. */
export function tableIdentites(scenario, joues = new Map()) {
  const t = new Map();
  for (const p of scenario.personnages || []) {
    const j = p.jouable && joues.get(p.id);
    t.set(p.id, j ? { prenom: j.prenom, nom: j.nom || "", genre: j.genre, complet: nomComplet(j) } : identiteParDefaut(p));
  }
  return t;
}

/** Remplace les repères connus d'un texte ; un repère inconnu (ou une accolade d'un motif) reste tel quel. */
export function remplacer(texte, table) {
  if (typeof texte !== "string" || !texte.includes("{")) return texte;
  return texte.replace(REPERE, (tout, id, champ, masc, fem) => {
    const i = table.get(id);
    if (!i) return tout;
    if (champ === "prenom") return i.prenom;
    if (champ === "nom") return i.nom || i.prenom;
    if (masc !== undefined) return i.genre === "f" ? fem : masc;
    return i.complet;
  });
}

const parcourir = (v, table) => {
  if (typeof v === "string") return remplacer(v, table);
  if (Array.isArray(v)) return v.map((x) => parcourir(x, table));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, parcourir(x, table)]));
  return v;
};

/**
 * Scénario de la partie : repères remplacés partout ; un rôle joué prend le nom (et l'identité) de son joueur.
 * `joueurs` : [ { personnage, identite? } ]. Sans repère ni identité, renvoie un scénario au contenu identique.
 */
export function personnaliser(scenario, joueurs = []) {
  const joues = new Map(joueurs.filter((j) => j.personnage && j.identite).map((j) => [j.personnage, j.identite]));
  const table = tableIdentites(scenario, joues);
  const s = parcourir(scenario, table);
  for (const p of s.personnages || []) {
    const i = joues.get(p.id);
    if (!i) continue;
    p.nom = nomComplet(i);
    p.identite = { prenom: i.prenom, nom: i.nom || "", genre: i.genre };
  }
  return s;
}
