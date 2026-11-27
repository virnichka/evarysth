#!/usr/bin/env node
// Vérifie un scénario : schéma, puis vérificateur (worker/src/scenario/verifier.js) ; compare au décor public
// `scenarios/<id>.public.json` s'il existe. Avec --simuler, joue aussi des parties simulées (2 et max joueurs,
// chaque durée annoncée) et indique si les enquêteurs trouvent le coupable.
// Usage : node jeu/outils/verifier-scenario.mjs <fichier.json> [--simuler]
// Sortie : n'affiche jamais la solution (ni le coupable, ni les indices) ; code 1 si une erreur est trouvée.
import { readFileSync, existsSync } from "node:fs";
import { verifierScenario, comparerDecor } from "../worker/src/scenario/verifier.js";
import { simulerPartie } from "./simulation.mjs";

const args = process.argv.slice(2);
const fichier = args.find((a) => !a.startsWith("--"));
if (!fichier) { console.error("usage : node jeu/outils/verifier-scenario.mjs <fichier.json> [--simuler]"); process.exit(2); }

let scenario;
try { scenario = JSON.parse(readFileSync(fichier, "utf8")); } catch (e) { console.error(`lecture impossible : ${e.message}`); process.exit(1); }
const r = verifierScenario(scenario);
const decor = new URL(`../scenarios/${scenario.id}.public.json`, import.meta.url);
if (scenario.id && existsSync(decor)) {
  for (const e of comparerDecor(scenario, JSON.parse(readFileSync(decor, "utf8")))) r.erreurs.push(`décor public : ${e}`);
  r.ok = r.erreurs.length === 0;
}

console.log(`Scénario « ${scenario.fiche?.titre ?? "?"} » (${scenario.id ?? "?"})`);
if (scenario.indices) console.log(`  ${scenario.personnages.length} personnages, ${scenario.lieux.length} pièces, ${scenario.indices.length} indices dont ${scenario.indices.filter((i) => !i.vrai).length} fausses pistes, ${scenario.evenements.length} événements`);
for (const e of r.erreurs) console.log(`  ✗ ${e}`);
for (const a of r.avertissements) console.log(`  ! ${a}`);
console.log(r.ok ? `  valide (${r.avertissements.length} avertissement(s))` : `  INVALIDE : ${r.erreurs.length} erreur(s)`);

if (r.ok && args.includes("--simuler")) {
  const f = scenario.fiche;
  for (const duree of f.durees) for (const n of [...new Set([f.joueurs.min, f.joueurs.max])]) for (const difficulte of f.difficultes) {
    const res = [1, 2, 3].map((graine) => simulerPartie(scenario, { joueurs: n, duree, difficulte, graine }));
    const justes = res.reduce((a, x) => a + x.justes, 0);
    const total = res.reduce((a, x) => a + x.enqueteurs, 0);
    const trouves = Math.round(res.reduce((a, x) => a + x.indicesTrouves.length, 0) / res.length);
    console.log(`  simulation ${duree}, ${n} joueurs, ${difficulte} : ${justes}/${total} votes justes, ${trouves}/${scenario.indices.length} indices trouvés en moyenne`);
  }
}
process.exit(r.ok ? 0 : 1);
