// Commun aux outils d'administration : exécution SQL sur la base D1 du jeu par wrangler (version épinglée du dépôt).
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const WORKER = join(dirname(fileURLToPath(import.meta.url)), "..", "worker");
export const WRANGLER = "wrangler@4.153.0";
export const BASE = "evarysth-jeu-db";

/** Littéral SQL sûr (texte, nombre, null). */
export function sql(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}

/** Exécute une requête (`--local` : base de `wrangler dev`, sinon `--remote`) ; `--command` si elle tient, sinon `--file`. */
export function executer(requete, { local = false } = {}) {
  // Banc de test (outils/e2e.mjs) : configuration et état locaux à part, passés par l'environnement.
  const cible = local ? ["--local", ...(process.env.JEU_D1_CONFIG ? ["-c", process.env.JEU_D1_CONFIG, "--persist-to", process.env.JEU_D1_ETAT] : [])] : ["--remote"];
  let dossier = null, args;
  if (Buffer.byteLength(requete) < 100_000) {
    args = ["-y", WRANGLER, "d1", "execute", BASE, ...cible, "--command", requete];
  } else {
    dossier = mkdtempSync(join(tmpdir(), "evj-"));
    writeFileSync(join(dossier, "requete.sql"), requete);
    args = ["-y", WRANGLER, "d1", "execute", BASE, ...cible, "--file", join(dossier, "requete.sql")];
  }
  try {
    const r = spawnSync("npx", args, { cwd: WORKER, stdio: "inherit" });
    if (r.status !== 0) throw new Error(`wrangler d1 execute a échoué (code ${r.status})`);
  } finally {
    if (dossier) rmSync(dossier, { recursive: true, force: true });
  }
}

export function options(argv, connues) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { o._.push(a); continue; }
    const [cle, val] = a.slice(2).split("=");
    if (!connues.includes(cle)) throw new Error(`option inconnue : ${a}`);
    o[cle] = val ?? true;
  }
  return o;
}
