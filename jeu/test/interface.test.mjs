// Contrôles de l'interface (site/) : écrans présents, sûreté du DOM, CSP, manifeste, démonstration conforme au contrat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ROUTES_ECRANS, trouverRoute } from "../site/app/routes.js";
import { creerFausseApi } from "../site/demo/api.js";
import { DECOR } from "../site/demo/decor.js";
import { typesDessines } from "../site/themes/illustre/meubles.js";
import { portes } from "../site/themes/illustre/plan.js";

const JEU = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(JEU, "site");
const lire = (f) => readFileSync(join(SITE, f), "utf8");
const fichiers = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? fichiers(join(d, f)) : [join(d, f)]));
const scripts = fichiers(SITE).filter((f) => f.endsWith(".js"));

test("chaque écran du cahier des charges a sa route et sa fonction", () => {
  const attendus = ["Connexion", "Accueil (mes parties)", "Création de partie", "Invitation", "Salle d'attente", "Plan", "Pièce", "Interrogatoire",
    "Indices", "Messages", "Mon rôle", "Journal", "Réglages", "Vote", "Révélation", "Administration", "Confidentialité et mentions"];
  const noms = ROUTES_ECRANS.map((r) => r.nom);
  for (const n of attendus) assert.ok(noms.includes(n), `écran manquant : ${n}`);
  for (const r of ROUTES_ECRANS) {
    const f = `app/ecrans/${r.module}.js`;
    assert.ok(existsSync(join(SITE, f)), f);
    assert.match(lire(f), new RegExp(`export (async )?function ${r.ecran}\\b`), `${f} n'exporte pas ${r.ecran}`);
  }
  assert.deepEqual(trouverRoute("/p/K7RX")?.params, { code: "K7RX" });
  assert.equal(trouverRoute("/partie/K7RX/messages/c_1")?.route.ecran, "conversation");
  assert.equal(trouverRoute("/partie/K7RX/inconnu"), null);
});

test("aucune insertion de HTML brut ni évaluation de code dans site/", () => {
  for (const f of scripts) {
    const t = readFileSync(f, "utf8");
    assert.ok(!/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write|\beval\s*\(|new Function\s*\(|setTimeout\(\s*["'`]/.test(t), `construction de code ou de HTML dans ${f}`);
  }
});

test("index.html respecte la CSP (aucun script ni gestionnaire en ligne) et ses ressources existent", () => {
  const html = lire("index.html");
  for (const m of html.matchAll(/<script\b([^>]*)>/g)) assert.match(m[1], /\bsrc="/, "script en ligne interdit par la CSP");
  assert.ok(!/\son[a-z]+=/i.test(html), "gestionnaire d'événement en ligne");
  for (const [, url] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) assert.ok(existsSync(join(SITE, url)), `ressource absente : ${url}`);
  assert.match(lire("_headers"), /script-src 'self';/);
  for (const f of fichiers(SITE).filter((x) => /\.(js|css|html)$/.test(x))) assert.ok(!/https?:\/\/(?!www\.w3\.org|wa\.me)/.test(readFileSync(f, "utf8").replace(/\/\/.*$/gm, "")), `domaine externe dans ${f}`);
});

test("manifeste web et icônes", () => {
  const m = JSON.parse(lire("site.webmanifest"));
  assert.equal(m.display, "standalone");
  assert.ok(m.icons.some((i) => i.sizes === "512x512") && m.icons.some((i) => i.sizes === "192x192"));
  for (const i of m.icons) assert.ok(existsSync(join(SITE, i.src)), i.src);
});

test("la démonstration ne s'active qu'avec ?demo", () => {
  const api = lire("app/api.js");
  assert.match(api, /export const DEMO = new URLSearchParams\(location\.search\)\.has\("demo"\);/);
  const imports = scripts.filter((f) => /demo\/api\.js/.test(readFileSync(f, "utf8")));
  assert.deepEqual(imports.map((f) => f.slice(SITE.length + 1)), ["app/api.js"]);
  assert.match(api, /if \(DEMO\) \{\s*fausse \?\?= \(await import\("\.\.\/demo\/api\.js"\)\)/);
});

test("le décor de démonstration est celui du dépôt", () => {
  const pub = JSON.parse(readFileSync(join(JEU, "scenarios/manoir-grevin.public.json"), "utf8"));
  delete pub.description;
  assert.deepEqual(JSON.parse(JSON.stringify(DECOR)), pub);
  const types = new Set(typesDessines());
  for (const l of DECOR.lieux) for (const e of l.elements) assert.ok(types.has(e.type), `meuble non dessiné : ${e.type}`);
  assert.ok(portes(DECOR.lieux).length >= 6, "portes du plan");
});

test("la fausse API suit le contrat (vue joueur, actions, vote, révélation)", () => {
  const exemple = JSON.parse(readFileSync(join(JEU, "docs/contrats.md"), "utf8").match(/`vueJoueur`[^`]*```json\n([\s\S]*?)```/)[1]);
  const a = creerFausseApi(null, () => Date.UTC(2026, 10, 27, 10));
  const t = (m, c, b) => a.traiter(m, c, b);
  assert.equal(t("GET", "/api/moi").statut, 401);
  assert.equal(t("POST", "/api/auth/verifier", { email: "a@b.fr", code: "000000" }).donnees.erreur.code, "code_invalide");
  assert.equal(t("POST", "/api/auth/verifier", { email: "a@b.fr", code: "123456" }).statut, 200);
  t("PATCH", "/api/moi", { pseudo: "Julie" });
  const vue = t("GET", "/api/parties/K7RX/etat").donnees;
  for (const k of Object.keys(exemple)) assert.ok(k in vue, `vueJoueur.${k}`);
  for (const k of ["partie", "moi", "plan", "vote"]) for (const c of Object.keys(exemple[k])) assert.ok(c in vue[k], `vueJoueur.${k}.${c}`);
  for (const l of vue.plan.lieux) assert.equal(l.elements.length > 0, l.explore, `éléments listés seulement une fois la pièce explorée (${l.id})`);
  const ferme = t("POST", "/api/parties/K7RX/actions", { type: "deplacer", lieu: "bureau" });
  assert.equal(ferme.statut, 409);
  assert.match(ferme.donnees.erreur.message, /\S/);
  const dep = t("POST", "/api/parties/K7RX/actions", { type: "deplacer", lieu: "cuisine" }).donnees;
  assert.equal(dep.vue.moi.lieu, "cuisine");
  const f = t("POST", "/api/parties/K7RX/actions", { type: "fouiller", element: "cuisine-buffet" }).donnees;
  assert.ok(f.resultat.indices.length === 1 && f.vue.indices.some((i) => i.id === f.resultat.indices[0].id));
  assert.equal(t("POST", "/api/parties/K7RX/actions", { type: "interroger", personnage: "mme-roux" }).donnees.vue.moi.interrogatoire.questionsRestantes, 3);
  assert.equal(t("POST", "/api/parties/K7RX/actions", { type: "fouiller", element: "cuisine-table" }).donnees.erreur.code, "plus_d_actions");
  assert.equal(t("GET", "/api/parties/K7RX/revelation").statut, 403);
  t("POST", "/api/demo/parties/K7RX/avancer");
  const crime = t("GET", "/api/parties/K7RX/etat").donnees.vote.crimes[0];
  const vote = t("POST", "/api/parties/K7RX/vote", { crimes: { [crime.id]: { coupable: "victor", justification: "La clé." } } });
  assert.equal(vote.statut, 200);
  assert.equal(vote.donnees.vote.crimes[crime.id].coupable, "victor");
  assert.equal(t("POST", "/api/parties/K7RX/vote", { coupable: "victor", justification: "La clé." }).statut, 200, "forme à un crime acceptée");
  t("POST", "/api/demo/parties/K7RX/avancer");
  assert.equal(t("GET", "/api/parties/K7RX/etat").donnees.partie.phase, "cloture");
  t("POST", "/api/demo/parties/K7RX/avancer");
  const r = t("GET", "/api/parties/K7RX/revelation").donnees;
  for (const k of ["crimes", "coupable", "votes", "commentaire", "chronologie", "recaps", "titres", "scores"]) assert.ok(k in r, `revelation.${k}`);
  for (const k of ["id", "nom", "question", "coupable", "chronologie", "votes"]) assert.ok(k in r.crimes[0], `revelation.crimes[].${k}`);
  assert.ok(r.scores.every((s) => s.parCrime?.[r.crimes[0].id]), "scores.parCrime");
  assert.equal(t("GET", "/api/rien").statut, 404);
});

test("illustrations des pièces : image présente, pièces et éléments du décor public, zones dans la vue", async () => {
  const { decors, illustrer } = await import("../site/decors/index.js");
  const { readFileSync, existsSync, readdirSync } = await import("node:fs");
  for (const [scenario, pieces] of Object.entries(decors())) {
    const decor = JSON.parse(readFileSync(new URL(`../scenarios/${scenario}.public.json`, import.meta.url), "utf8"));
    for (const [lieuId, zones] of Object.entries(pieces)) {
      const lieu = decor.lieux.find((l) => l.id === lieuId);
      assert.ok(lieu, `${scenario} : pièce inconnue ${lieuId}`);
      assert.ok(existsSync(new URL(`../site/decors/${scenario}/${lieuId}.webp`, import.meta.url)), `${scenario}/${lieuId}.webp manquant`);
      for (const [id, z] of Object.entries(zones)) {
        assert.ok(lieu.elements.some((e) => e.id === id), `${scenario}/${lieuId} : élément inconnu ${id}`);
        assert.ok(z.x >= 0 && z.y >= 0 && z.x + z.l <= 100 && z.y + z.h <= 100, `${id} : zone hors de la vue`);
      }
      assert.equal(illustrer(lieu, scenario).illustration, `/decors/${scenario}/${lieuId}.webp`);
    }
    for (const f of readdirSync(new URL(`../site/decors/${scenario}/`, import.meta.url))) assert.ok(pieces[f.replace(/\.webp$/, "")], `${f} : image sans zones`);
  }
  assert.equal(illustrer({ id: "hall", elements: [] }, "inconnu").illustration, undefined, "sans illustration : lieu inchangé");
});
