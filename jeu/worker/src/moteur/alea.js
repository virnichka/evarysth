// Hasard rejouable : générateur mulberry32 dont l'état (entier 32 bits) est rangé dans l'état de partie (`etat.alea`).

/** Tire un réel dans [0, 1) et avance la graine stockée dans `porteur.alea`. */
export function tirer(porteur) {
  let t = (porteur.alea = (porteur.alea + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const choisir = (porteur, liste) => liste[Math.floor(tirer(porteur) * liste.length)];

export function melanger(porteur, liste) {
  const l = [...liste];
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(tirer(porteur) * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

/** Graine 32 bits à partir d'un nombre ou d'un texte. */
export function graineDe(valeur) {
  if (Number.isInteger(valeur)) return valeur >>> 0;
  let h = 2166136261;
  for (const c of String(valeur ?? "")) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}
