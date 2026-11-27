#!/usr/bin/env node
// Test de bout en bout du jeu : banc local complet (Worker + Pages + D1 + Durable Object), parcours Playwright, arrêt.
// Usage : node jeu/outils/e2e.mjs [--garder]   (--garder : laisse les serveurs tourner après le test, pour déboguer ;
//   E2E_VERBEUX=1 : journaux des serveurs ; E2E_JOURNAL=<fichier> : copie du journal du Worker)
// Banc : `wrangler dev` du Worker avec une configuration générée sans le bloc [ai] (IA_FOURNISSEUR=simulee,
// EMAIL_MODE=console : le code de connexion n'apparaît que dans le journal du Worker, MODE_TEST=1 : horloge de test
// POST /api/test/avancer), `wrangler pages dev site` relié au Worker par la liaison de service API, D1 local migré,
// scénario d'exemple chargé, compte hôte désigné administrateur. Tout l'état vit dans un dossier temporaire.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { WRANGLER } from "./d1-commun.mjs";

const JEU = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT_API = 8797, PORT_SITE = 8798, PORT_INSPECTEUR = 9239;
const HOTE = "hote@e2e.test";
const garder = process.argv.includes("--garder");

const dossier = mkdtempSync(join(tmpdir(), "evj-e2e-"));
const etat = join(dossier, "etat");
const config = join(dossier, "wrangler.toml");

/** Configuration du Worker sans [ai] (l'IA distante demande un jeton), chemins absolus. */
function genererConfig() {
  const source = readFileSync(join(JEU, "worker", "wrangler.toml"), "utf8");
  const sections = source.split(/^(?=\[)/m).filter((s) => !/^\[ai\]/.test(s) && !/^\[observability\]/.test(s));
  const texte = sections.join("")
    .replace(/^main = .*$/m, `main = ${JSON.stringify(join(JEU, "worker", "src", "index.js"))}`)
    .replace(/^migrations_dir = .*$/m, `migrations_dir = ${JSON.stringify(join(JEU, "worker", "migrations"))}`);
  writeFileSync(config, texte);
}

const envOutils = { ...process.env, JEU_D1_CONFIG: config, JEU_D1_ETAT: etat };
function lancerSync(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: ["ignore", "inherit", "inherit"], env: envOutils, ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} : code ${r.status}`);
}

const processus = [];
const journalApi = [];
function demarrer(nom, args, cwd, journal) {
  const p = spawn("npx", ["-y", WRANGLER, ...args], { cwd, env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  const noter = (d) => {
    const t = d.toString();
    journal?.push(t);
    if (journal && process.env.E2E_JOURNAL) appendFileSync(process.env.E2E_JOURNAL, t);
    if (process.env.E2E_VERBEUX) process.stderr.write(`[${nom}] ${t}`);
  };
  p.stdout.on("data", noter);
  p.stderr.on("data", noter);
  processus.push(p);
  return p;
}

async function attendre(url, delai = 90_000) {
  const fin = Date.now() + delai;
  while (Date.now() < fin) {
    try { const r = await fetch(url); if (r.status < 500) return; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`serveur injoignable : ${url}`);
}

function arreter() {
  for (const p of processus) { try { process.kill(-p.pid, "SIGTERM"); } catch { /* déjà arrêté */ } }
  rmSync(dossier, { recursive: true, force: true });
}

async function principal() {
  genererConfig();
  lancerSync("npx", ["-y", WRANGLER, "d1", "migrations", "apply", "evarysth-jeu-db", "--local", "-c", config, "--persist-to", etat], { cwd: dossier });
  lancerSync(process.execPath, [join(JEU, "outils", "designer-admin.mjs"), HOTE, "--local"]);
  lancerSync(process.execPath, [join(JEU, "outils", "charger-scenario.mjs"), join(JEU, "scenarios", "exemple.json"), "--local", "--visibilite=public"]);

  const vars = { IA_FOURNISSEUR: "simulee", EMAIL_MODE: "console", MODE_TEST: "1", SITE_URL: `http://localhost:${PORT_SITE}` };
  demarrer("api", ["dev", "-c", config, "--persist-to", etat, "--port", String(PORT_API), "--inspector-port", String(PORT_INSPECTEUR),
    "--ip", "127.0.0.1", ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])], dossier, journalApi);
  await attendre(`http://127.0.0.1:${PORT_API}/api/sante`);
  demarrer("site", ["pages", "dev", "site", "--port", String(PORT_SITE), "--ip", "127.0.0.1", "--persist-to", join(dossier, "etat-pages"),
    "--inspector-port", String(PORT_INSPECTEUR + 1)], JEU);
  await attendre(`http://127.0.0.1:${PORT_SITE}/api/sante`);
  // La liaison de service API peut mettre un instant à trouver le Worker : on attend une vraie réponse de l'API.
  const fin = Date.now() + 60_000;
  for (;;) {
    const r = await fetch(`http://127.0.0.1:${PORT_SITE}/api/sante`).catch(() => null);
    if (r?.ok) break;
    if (Date.now() > fin) throw new Error(`le site ne joint pas le Worker (${r?.status})`);
    await new Promise((r) => setTimeout(r, 500));
  }

  const { parcours } = await import("./e2e-parcours.mjs");
  await parcours({ site: `http://localhost:${PORT_SITE}`, hote: HOTE, journalApi });
}

let code = 0;
try {
  await principal();
  console.log("e2e : parcours complet réussi.");
} catch (e) {
  code = 1;
  console.error("e2e : échec —", e?.stack || e);
  if (!process.env.E2E_VERBEUX) console.error("--- fin du journal du Worker ---\n" + journalApi.join("").split("\n").slice(-60).join("\n"));
}
if (garder) {
  console.log(`serveurs laissés en marche : http://localhost:${PORT_SITE} (Ctrl+C pour arrêter)`);
  process.on("SIGINT", () => { arreter(); process.exit(code); });
} else {
  arreter();
  process.exit(code);
}
