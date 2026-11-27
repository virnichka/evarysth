// Crimes et vérités tirées au sort (docs/scenario.md, « Plusieurs crimes et vérités tirées au sort ») : tirage d'une
// variante par crime, projection du scénario sur ce tirage, votes par crime. Fonctions pures.
import { graineDe, tirer } from "./alea.js";

export const CRIME_UNIQUE = "principal";
export const QUESTION_UNIQUE = "Qui est le coupable ?";

/** Crimes du scénario tel qu'écrit : `verite` à un crime devient le crime `principal` à une variante. */
export function crimesDe(scenario) {
  const v = scenario.verite || {};
  if (Array.isArray(v.crimes)) return v.crimes;
  const { coupable, mobile, modeOperatoire, chronologie } = v;
  return [{
    id: CRIME_UNIQUE, nom: scenario.fiche?.victime || scenario.fiche?.titre || "Le crime", question: QUESTION_UNIQUE,
    variantes: [{ id: "unique", coupable, mobile, modeOperatoire, chronologie }],
  }];
}

/** Crimes tirés d'un scénario projeté (`projeter`) : [ { id, nom, question, variante, coupable, mobile, …, possibles } ]. */
export const crimesTires = (scenario) => projeter(scenario).verite.crimes;
export const coupablesTires = (scenario) => [...new Set(crimesTires(scenario).map((c) => c.coupable))];
/** Coupables de toutes les variantes de tous les crimes (contrôle de sortie de l'IA). */
export const coupablesPossibles = (scenario) => [...new Set(crimesTires(scenario).flatMap((c) => c.possibles))];
/** Crime dont un indice accuse ou disculpe. */
export const crimeDeLIndice = (scenario, indice) => indice.crime || crimesTires(scenario)[0].id;

/**
 * Tirage d'une variante par crime : { crimeId: varianteId }. Flux de hasard propre, dérivé de la graine de la partie,
 * pour ne pas changer le reste du hasard (attribution, ordre) ; `force` impose des variantes (tests, simulation).
 */
export function tirage(scenario, graine, force = {}) {
  const porteur = { alea: (graineDe(graine) ^ 0x9e3779b9) >>> 0 };
  const t = {};
  for (const c of crimesDe(scenario)) {
    const r = tirer(porteur);
    const ids = c.variantes ? c.variantes.map((v) => v.id) : [c.variante];
    t[c.id] = ids.includes(force[c.id]) ? force[c.id] : ids[Math.floor(r * ids.length)];
  }
  return t;
}

/** Toutes les combinaisons de variantes (une par crime) : [ { crimeId: varianteId } ]. */
export function combinaisons(scenario) {
  let res = [{}];
  for (const c of crimesDe(scenario)) res = res.flatMap((t) => c.variantes.map((v) => ({ ...t, [c.id]: v.id })));
  return res;
}

const caches = new WeakMap();
const present = (variantes, tires) => !variantes || variantes.some((x) => tires.has(x));

/**
 * Scénario projeté sur un tirage : une variante par crime (`verite.crimes[]` avec `variante`, `possibles`), indices et
 * événements des variantes non tirées retirés, `sait` / `cache` des variantes tirées ajoutés aux personnages.
 * Idempotent (un scénario déjà projeté est rendu tel quel) ; calculé une fois par scénario et tirage.
 */
export function projeter(scenario, t) {
  if (scenario.verite?.projete) return scenario;
  const cle = JSON.stringify(t || {});
  let parTirage = caches.get(scenario);
  if (!parTirage) caches.set(scenario, (parTirage = new Map()));
  if (parTirage.has(cle)) return parTirage.get(cle);

  const crimes = crimesDe(scenario).map((c) => {
    const v = c.variantes.find((x) => x.id === t?.[c.id]) || c.variantes[0];
    return {
      id: c.id, nom: c.nom, question: c.question, variante: v.id,
      coupable: v.coupable, mobile: v.mobile, modeOperatoire: v.modeOperatoire, chronologie: v.chronologie || [],
      possibles: [...new Set(c.variantes.map((x) => x.coupable))],
      sait: v.sait || {}, cache: v.cache || {},
    };
  });
  const tires = new Set(crimes.map((c) => `${c.id}.${c.variante}`));
  const personnages = scenario.personnages.map((p) => {
    const sait = crimes.flatMap((c) => c.sait[p.id] || []);
    const cache = crimes.flatMap((c) => c.cache[p.id] || []);
    return sait.length || cache.length ? { ...p, sait: [...(p.sait || []), ...sait], cache: [...(p.cache || []), ...cache] } : p;
  });
  const s = {
    ...scenario,
    personnages,
    verite: { projete: true, crimes: crimes.map(({ sait, cache, ...c }) => c) },
    indices: scenario.indices.filter((i) => present(i.apparition?.variantes, tires)),
    evenements: (scenario.evenements || []).filter((e) => present(e.variantes, tires)),
  };
  parTirage.set(cle, s);
  return s;
}

/** Réponses d'un vote par crime : { crimeId: { coupable, justification } } (un vote à un crime : le premier). */
export function reponsesDuVote(scenario, vote) {
  if (!vote) return {};
  if (vote.crimes) return vote.crimes;
  return { [crimesTires(scenario)[0].id]: { coupable: vote.coupable, justification: vote.justification } };
}

/** Vote tel que le contrat le rend : réponses par crime, et celles du premier crime à la racine. */
export function formeDuVote(scenario, vote) {
  if (!vote) return null;
  const crimes = reponsesDuVote(scenario, vote);
  const premier = crimes[crimesTires(scenario)[0].id] || {};
  return { crimes, coupable: premier.coupable ?? null, justification: premier.justification ?? "", le: vote.le };
}
