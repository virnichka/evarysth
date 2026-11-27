#!/usr/bin/env node
// Charge un scénario complet dans la base D1 du jeu (administrateur). Le fichier reste hors du dépôt (ex. scenarios/prives/).
// Usage : node jeu/outils/charger-scenario.mjs <fichier.json> [--visibilite=prive|hotes|public] [--local] [--essai]
//   --local : base locale de `wrangler dev` ; --essai : valide et affiche la requête sans rien exécuter.
// Il faut un accès Cloudflare (CLOUDFLARE_API_TOKEN, ou `npx wrangler@4.153.0 login`) pour --remote (par défaut).
import { readFileSync } from "node:fs";
import { valider } from "../worker/src/scenario/schema.js";
import { sql, executer, options } from "./d1-commun.mjs";

const VISIBILITES = ["prive", "hotes", "public"];

async function principal() {
  const o = options(process.argv.slice(2), ["visibilite", "local", "essai"]);
  if (o._.length !== 1) throw new Error("usage : node jeu/outils/charger-scenario.mjs <fichier.json> [--visibilite=prive|hotes|public] [--local] [--essai]");
  if (o.visibilite && !VISIBILITES.includes(o.visibilite)) throw new Error(`--visibilite : ${VISIBILITES.join(", ")}`);
  const scenario = JSON.parse(readFileSync(o._[0], "utf8"));
  const schema = JSON.parse(readFileSync(new URL("../schema/scenario.schema.json", import.meta.url), "utf8"));
  const r = valider(schema, scenario);
  if (!r.ok) throw new Error(`scénario non conforme au schéma :\n  ${r.erreurs.join("\n  ")}`);
  let verifierScenario = null;
  try { ({ verifierScenario } = await import("../worker/src/scenario/verifier.js")); } catch { /* vérificateur pas encore livré */ }
  if (verifierScenario) {
    const v = await verifierScenario(scenario);
    if (!v.ok) throw new Error(`scénario incohérent :\n  ${(v.erreurs || []).join("\n  ")}`);
  } else console.warn("(vérificateur de scénario absent : seul le schéma est contrôlé)");

  const visibilite = o.visibilite || "prive";
  const requete = `INSERT INTO scenarios (id, titre, fiche, contenu, proprietaire_id, visibilite, maj_le) VALUES (${[
    sql(scenario.id), sql(scenario.fiche.titre), sql(JSON.stringify(scenario.fiche)), sql(JSON.stringify(scenario)),
    "(SELECT id FROM comptes WHERE role = 'admin' ORDER BY cree_le LIMIT 1)", sql(visibilite), sql(Date.now()),
  ].join(", ")}) ON CONFLICT (id) DO UPDATE SET titre = excluded.titre, fiche = excluded.fiche, contenu = excluded.contenu, maj_le = excluded.maj_le${
    o.visibilite ? ", visibilite = excluded.visibilite" : ""};`;
  if (o.essai) { console.log(`${requete.slice(0, 300)}… (${requete.length} caractères)`); return; }
  executer(requete, { local: !!o.local });
  console.log(`scénario « ${scenario.fiche.titre} » (${scenario.id}) chargé${o.visibilite ? `, visibilité ${visibilite}` : ""}.`);
}

principal().catch((e) => { console.error(e.message); process.exit(1); });
