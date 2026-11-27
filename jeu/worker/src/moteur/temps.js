// Tours et échéances : conversion des tours base 5, heure du récit dans un fuseau (sans dépendance, par Intl).
import { REGLAGES } from "../../../site/commun/contrat.js";

const MINUTE = 60_000;
const JOUR = 24 * 60 * MINUTE;
/** 3 jours : le premier tour dure au moins ce délai (lancée à 19 h, la partie avance le lendemain à 20 h). */
export const PREMIER_TOUR_MIN_MS = 6 * 60 * MINUTE;

export const dureeDe = (id) => REGLAGES.durees.find((d) => d.id === id) || REGLAGES.durees.find((d) => d.id === REGLAGES.defaut.duree);

/** Tour réel d'un tour écrit en base 5 (0 reste 0) : ⌈N × t / 5⌉. */
export const tourReel = (t, nbTours) => (t <= 0 ? 0 : Math.min(nbTours, Math.ceil((nbTours * t) / 5)));

/** Décalage (ms) du fuseau à l'instant `ms` : heure locale − heure UTC. */
export function decalage(ms, fuseau) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: fuseau, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}

/** Premier instant strictement après `apres` où il est `heure` ("20:00") dans `fuseau`. */
export function prochaineHeure(apres, heure, fuseau) {
  const [h, m] = String(heure || "20:00").split(":").map(Number);
  const local = new Date(apres + decalage(apres, fuseau));
  let cible = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h || 0, m || 0);
  for (let i = 0; i < 3; i++) {
    const utc = cible - decalage(cible - decalage(cible, fuseau), fuseau);
    if (utc > apres) return utc;
    cible += JOUR;
  }
  return apres + JOUR;
}

/**
 * Échéance du tour qui commence. Soirée : `minutesParTour` après l'échéance précédente (ou maintenant si elle est
 * dépassée). Jours : heure du récit suivante (premier tour : au moins PREMIER_TOUR_MIN_MS). Rythme `hote` : aucune
 * échéance (null), seul l'hôte fait avancer la partie.
 */
export function echeance(reglages, precedente, maintenant) {
  if (reglages.rythme === "hote") return null;
  const d = dureeDe(reglages.duree);
  if (d.minutesParTour) {
    const pas = d.minutesParTour * MINUTE;
    const base = precedente ?? maintenant;
    return base + pas > maintenant ? base + pas : maintenant + pas;
  }
  const heure = reglages.heureRecit || REGLAGES.defaut.heureRecit;
  const fuseau = reglages.fuseau || REGLAGES.defaut.fuseau;
  const apres = precedente == null ? maintenant + PREMIER_TOUR_MIN_MS : Math.max(precedente, maintenant) + 60 * MINUTE;
  return prochaineHeure(apres, heure, fuseau);
}
