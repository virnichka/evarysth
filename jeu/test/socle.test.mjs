// Contrôles du socle : contrat d'API, schéma de scénario, confidentialité, isolement de la boutique.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { valider } from "../worker/src/scenario/schema.js";
import { traiter, routesHorsContrat } from "../worker/src/routes.js";
import { ROUTES, ERREURS } from "../site/commun/contrat.js";

const JEU = join(dirname(fileURLToPath(import.meta.url)), "..");
const lireJson = (f) => JSON.parse(readFileSync(join(JEU, f), "utf8"));
const schema = lireJson("schema/scenario.schema.json");

test("le scénario d'exemple suit le schéma", () => {
  const r = valider(schema, lireJson("scenarios/exemple.json"));
  assert.deepEqual(r.erreurs, []);
});

test("le schéma refuse un scénario incomplet ou mal typé", () => {
  const s = lireJson("scenarios/exemple.json");
  delete s.verite;
  s.fiche.modes = ["inconnu"];
  s.lieux[0].id = "Avec Majuscule";
  const r = valider(schema, s);
  assert.equal(r.ok, false);
  assert.ok(r.erreurs.some((e) => e.includes("verite")));
  assert.ok(r.erreurs.some((e) => e.includes("/fiche/modes/0")));
  assert.ok(r.erreurs.some((e) => e.includes("/lieux/0/id")));
  const proto = lireJson("scenarios/exemple.json");
  proto.constructor = {};
  proto.fiche.toString = 5;
  assert.equal(valider(schema, proto).ok, false, "clés héritées du prototype acceptées");
});

test("le décor public du manoir suit le schéma et ne contient aucune solution", () => {
  const p = lireJson("scenarios/manoir-grevin.public.json");
  const sous = (def) => ({ $ref: `#/$defs/${def}`, $defs: schema.$defs });
  assert.deepEqual(valider(schema.properties.fiche, p.fiche).erreurs, []);
  for (const l of p.lieux) assert.deepEqual(valider(sous("lieu"), l).erreurs, [], l.id);
  const ids = new Set(p.lieux.map((l) => l.id));
  for (const l of p.lieux) for (const v of l.liaisons) assert.ok(ids.has(v) && p.lieux.find((x) => x.id === v).liaisons.includes(l.id), `${l.id} ↔ ${v}`);
  const interdits = ["verite", "indices", "evenements", "garde", "sait", "cache", "caractere", "objectifSecret", "emploiDuTemps", "secours"];
  const cles = JSON.stringify(p).match(/"([A-Za-z]+)":/g).map((c) => c.slice(1, -2));
  for (const c of interdits) assert.ok(!cles.includes(c), `clé privée « ${c} » dans le décor public`);
});

test("le dépôt ne contient aucun scénario jouable", () => {
  const fichiers = readdirSync(join(JEU, "scenarios"));
  for (const f of fichiers) if (f !== "prives") assert.ok(f === "exemple.json" || f.endsWith(".public.json"), `fichier inattendu : scenarios/${f}`);
});

function fichiers(dossier) {
  return readdirSync(dossier).flatMap((f) => (statSync(join(dossier, f)).isDirectory() ? fichiers(join(dossier, f)) : [join(dossier, f)]));
}

test("le site (servi au navigateur) ne contient ni scénario ni solution", () => {
  for (const f of fichiers(join(JEU, "site"))) {
    const t = readFileSync(f, "utf8");
    assert.ok(!/"verite"\s*:/.test(t) && !/"coupable"\s*:/.test(t), `solution possible dans ${f}`);
  }
});

test("contrat : chaque route est unique, chaque code d'erreur a un statut HTTP", () => {
  const cles = ROUTES.map((r) => `${r.m} ${r.p}`);
  assert.equal(new Set(cles).size, cles.length);
  for (const [code, statut] of Object.entries(ERREURS)) assert.ok(statut >= 400 && statut < 600, code);
  assert.deepEqual(routesHorsContrat(), []);
});

const req = (m, chemin, init = {}) => new Request(`https://jeu.evarysth.fr${chemin}`, { method: m, ...init });

test("API : santé, adresse inconnue, méthode, route pas encore livrée, origine", async () => {
  const sante = await traiter(req("GET", "/api/sante"), {}, {});
  assert.equal(sante.status, 200);
  assert.equal((await sante.json()).ok, true);
  assert.equal((await traiter(req("GET", "/api/rien"), {}, {})).status, 404);
  assert.equal((await traiter(req("DELETE", "/api/sante"), {}, {})).status, 405);
  const pasPret = await traiter(req("GET", "/api/parties/K7RX/etat"), {}, {});
  assert.ok([401, 501].includes(pasPret.status));
  assert.ok((await pasPret.json()).erreur.code);
  const autre = await traiter(req("POST", "/api/auth/code", { headers: { origin: "https://exemple.com" }, body: "{}" }), {}, {});
  assert.equal(autre.status, 403);
  assert.equal((await traiter(req("GET", "/api/parties/%E0"), {}, {})).status, 400);
  assert.equal((await traiter(req("GET", "/api/parties/a%2Fb"), {}, {})).status, 400);
  assert.equal((await traiter(req("HEAD", "/api/sante"), {}, {})).status, 200);
  const gros = await traiter(req("POST", "/api/auth/code", { body: JSON.stringify({ x: "é".repeat(20000) }) }), {}, {});
  assert.ok([413, 501].includes(gros.status));
});

test("la boutique ne publie pas le dossier du jeu", () => {
  const pages = readFileSync(join(JEU, "..", ".github", "workflows", "pages.yml"), "utf8");
  assert.match(pages, /rm -rf [^\n]*\bjeu\b/);
});
