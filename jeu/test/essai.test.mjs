// Banc de bout en bout : la route de test et le mode e-mail « console » n'existent pas en production.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { traiter } from "../worker/src/routes.js";
import { envoyerEmail } from "../worker/src/email.js";

const requete = () => new Request("https://jeu.evarysth.fr/api/test/avancer", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });

test("POST /api/test/avancer répond 404 sans MODE_TEST", async () => {
  for (const env of [{}, { MODE_TEST: "0" }, { MODE_TEST: "true" }]) {
    const r = await traiter(requete(), env, {});
    assert.equal(r.status, 404);
  }
});

test("POST /api/test/avancer est actif avec MODE_TEST=1", async () => {
  const db = { prepare: () => ({ bind: () => ({ first: async () => null }) }) };
  const r = await traiter(requete(), { MODE_TEST: "1", DB: db }, {});
  assert.equal(r.status, 404);
  assert.equal((await r.json()).erreur.message, "Partie inconnue");
});

test("MODE_TEST n'apparaît dans aucune configuration déployée", () => {
  for (const f of ["../wrangler.toml", "../worker/wrangler.toml"]) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /MODE_TEST/);
});

test("le mode e-mail console est refusé dès que la clé Brevo existe", async () => {
  const journal = [];
  const log = console.log;
  console.log = (...a) => journal.push(a.join(" "));
  const db = { prepare: () => ({ bind: () => ({ first: async () => null }) }) };
  try {
    const r = await envoyerEmail({ EMAIL_MODE: "console", BREVO_API_KEY: "x", DB: db }, { a: "a@b.fr", sujet: "S", texte: "secret 123456" });
    assert.equal(r.motif, "mode_test");
    assert.ok(!journal.join("\n").includes("123456"));
  } finally { console.log = log; }
});
