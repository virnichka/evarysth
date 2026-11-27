// Navigation interne. `?demo` est conservé dans toutes les adresses pendant une démonstration.
import { DEMO } from "./api.js";

export function adresse(chemin) {
  if (!DEMO) return chemin;
  const [c, q = ""] = chemin.split("?");
  return q ? `${c}?demo&${q}` : `${c}?demo`;
}

export function aller(chemin, { remplacer = false } = {}) {
  const cible = adresse(chemin);
  if (remplacer) history.replaceState(null, "", cible); else history.pushState(null, "", cible);
  dispatchEvent(new Event("jeu:naviguer"));
}
