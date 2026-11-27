// Faux D1 pour les tests, sur node:sqlite (sans dépendance npm), migrations de jeu/worker/migrations appliquées.
// API reprise de D1 : prepare(sql).bind(...).first(col?) / all() / run() / raw(), batch([...]), exec(sql).
// Usage : `const env = { DB: creerD1() }` ; `db.sqlite` donne la base brute (préparer un cas, avancer une date…).
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "worker", "migrations");

const ordinaire = (ligne) => (ligne ? { ...ligne } : ligne);

class Requete {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...params) {
    for (const p of params) if (p === undefined) throw new TypeError(`D1_TYPE_ERROR: undefined lié dans « ${this.sql} »`);
    return new Requete(this.db, this.sql, params.map((p) => (typeof p === "boolean" ? Number(p) : p)));
  }
  #stmt() { return this.db.prepare(this.sql); }
  async first(colonne) {
    const ligne = ordinaire(this.#stmt().get(...this.params)) ?? null;
    if (colonne === undefined || ligne === null) return ligne;
    if (!(colonne in ligne)) throw new Error(`D1_COLUMN_NOTFOUND: ${colonne}`);
    return ligne[colonne];
  }
  async all() { return this._all(); }
  _all() {
    const s = this.#stmt();
    if (s.columns().length === 0) {
      const r = s.run(...this.params);
      return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    }
    const results = s.all(...this.params).map(ordinaire);
    return { results, success: true, meta: { changes: 0, rows_read: results.length } };
  }
  async run() {
    const r = this._all();
    return { ...r, results: r.results };
  }
  async raw() { const s = this.#stmt(); s.setReturnArrays?.(true); return s.all(...this.params); }
}

export function creerD1({ migrations = true } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  if (migrations) for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) db.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  return {
    sqlite: db,
    prepare: (sql) => new Requete(db, sql),
    async exec(sql) { db.exec(sql); return { count: 1, duration: 0 }; },
    async batch(requetes) {
      db.exec("BEGIN");
      try {
        const res = requetes.map((r) => r._all());
        db.exec("COMMIT");
        return res;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
