// Parcours Playwright du test de bout en bout (lancé par outils/e2e.mjs, serveurs déjà prêts).
// Deux joueurs (hôte et ami, 360 × 780) jouent une Soirée complète dans le vrai site, puis une partie de 3 jours avance
// seule jusqu'à la révélation. Toutes les réponses réseau sont relues : aucune ne doit contenir la vérité avant la révélation.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { crimesDe } from "../worker/src/moteur/verites.js";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SCENARIO = JSON.parse(readFileSync(new URL("../scenarios/exemple.json", import.meta.url), "utf8"));
const CRIMES = crimesDe(SCENARIO);
const AMI = "ami@e2e.test";
const DELAI = 20_000;

const etape = (t) => console.log(`e2e · ${t}`);

/** Code de connexion envoyé à `email` : lu dans le journal du Worker (EMAIL_MODE=console), jamais par l'API. */
async function codeDe(journal, email, depuis) {
  const masque = `${email[0]}***@${email.split("@")[1]}`;
  const fin = Date.now() + DELAI;
  while (Date.now() < fin) {
    const texte = journal.join("").slice(depuis);
    const blocs = texte.split("e-mail (console) pour ").filter((b) => b.startsWith(masque));
    const m = blocs.length && /code de connexion est : (\d{6})/.exec(blocs[blocs.length - 1]);
    if (m) return m[1];
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`code de connexion introuvable pour ${masque}`);
}

/** L'écran tient dans la largeur du téléphone (360 px) : pas de défilement horizontal de la page. */
async function sansDefilementLateral(page, ecran) {
  const { large, vue } = await page.evaluate(() => ({ large: document.documentElement.scrollWidth, vue: window.innerWidth }));
  assert.ok(large <= vue, `${ecran} : page plus large que l'écran (${large} > ${vue} px)`);
}

/**
 * Textes secrets du scénario, à ne jamais servir avant la révélation (sauf ce que ce joueur a le droit de voir) :
 * la vérité de toutes les variantes de tous les crimes, quel que soit le tirage de la partie.
 */
function secrets() {
  const liste = crimesDe(SCENARIO).flatMap((cr) => cr.variantes.flatMap((v) => {
    const ou = `verite ${cr.id}.${v.id}`;
    return [[`${ou}.mobile`, v.mobile], [`${ou}.modeOperatoire`, v.modeOperatoire], ...v.chronologie.map((c, i) => [`${ou}.chronologie[${i}]`, c.fait])];
  }));
  liste.push(
    ...(SCENARIO.garde?.interdits || []).flatMap((g, i) => g.motifs.map((m) => [`garde[${i}]`, m])),
    ...SCENARIO.indices.flatMap((x) => [[`indice ${x.id}.prouve`, x.prouve]]),
  );
  const secretsDe = (pid, liste) => (liste || []).flatMap((c) => [[pid, `cache ${pid}.${c.id}`, c.texte], ...(c.aveu ? [[pid, `aveu ${pid}.${c.id}`, c.aveu]] : [])]);
  const caches = [
    ...SCENARIO.personnages.flatMap((p) => secretsDe(p.id, p.cache)),
    ...crimesDe(SCENARIO).flatMap((cr) => cr.variantes.flatMap((v) => Object.entries(v.cache || {}).flatMap(([pid, l]) => secretsDe(pid, l)))),
  ];
  const indices = SCENARIO.indices.map((x) => [x.id, x.texte]);
  return { liste, caches, indices };
}
const CLES = ["verite", "modeOperatoire", "mobile", "chronologie", "cache", "garde", "prouve", "accuse", "cedeSi", "emploiDuTemps", "temoins", "aveu"];

/** Fautes de confidentialité d'un corps de réponse servi au joueur `s` (personnage et rôle connus par sa propre vue). */
function fautesDans(corps, json, s) {
  const { liste, caches, indices } = SECRETS;
  const f = [];
  for (const [quoi, t] of liste) if (corps.includes(t)) f.push(quoi);
  for (const [proprio, quoi, t] of caches) if (proprio !== s.personnage && corps.includes(t)) f.push(quoi);
  for (const [id, t] of indices) if (corps.includes(t) && !corps.includes(`"id":"${id}"`)) f.push(`texte de l'indice ${id} sans l'indice trouvé`);
  if (json) {
    for (const c of CLES) if (corps.includes(`"${c}":`)) f.push(`clé « ${c} »`);
    if (/"coupable":\{/.test(corps)) f.push("coupable révélé");
    if (s.role === "suspect" && corps.includes('"role":"coupable"')) f.push("rôle de coupable d'un autre joueur");
  }
  return f;
}
const SECRETS = secrets();

/** Espion d'un contexte de navigateur : relit chaque réponse (API, HTML, JS, CSS…) servie avant la révélation. */
function espionner(contexte, nom, fautes) {
  const s = { nom, personnage: null, role: null, revelees: new Set(), reponses: 0 };
  contexte.on("response", async (r) => {
    const url = r.url();
    let corps;
    try { corps = await r.text(); } catch { return; }
    // Une partie dont la révélation est ouverte n'a plus de secret : ses réponses ne sont plus relues (les autres, si).
    const partie = /\/api\/parties\/([^/?]+)\//.exec(url)?.[1];
    if (partie && (/\/revelation$/.test(url) || /"phase":"revelation"/.test(corps))) s.revelees.add(partie);
    if (partie && s.revelees.has(partie)) return;
    s.reponses++;
    const json = /json/.test(r.headers()["content-type"] || "");
    const moi = json && /"personnage":\{"id":"([^"]+)"[^{}]*?"role":"(\w+)"/.exec(corps);
    if (moi) { s.personnage = moi[1]; s.role = moi[2]; }
    for (const quoi of fautesDans(corps, json, s)) fautes.push(`${nom} : ${quoi} dans ${url}`);
  });
  return s;
}

async function nouveauJoueur(navigateur, nom, site, fautes, erreurs) {
  const contexte = await navigateur.newContext({ viewport: { width: 360, height: 780 }, locale: "fr-FR", timezoneId: "Europe/Paris" });
  await contexte.grantPermissions(["clipboard-read", "clipboard-write"], { origin: site });
  const espion = espionner(contexte, nom, fautes);
  const page = await contexte.newPage();
  page.setDefaultTimeout(DELAI);
  const joueur = { nom, contexte, page, espion, connecte: false };
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const url = m.location()?.url || "?";
    // Avant connexion, le site demande la session (GET /api/moi → 401 non_connecte, contrat) : le navigateur le journalise.
    if (!joueur.connecte && url.endsWith("/api/moi") && /status of 401/.test(m.text())) return;
    erreurs.push(`${nom} console : ${m.text()} (${url})`);
  });
  page.on("pageerror", (e) => erreurs.push(`${nom} page : ${e.message}`));
  return joueur;
}

async function connecter(joueur, site, email, pseudo, journal) {
  const { page } = joueur;
  await page.goto(`${site}/connexion`);
  await page.getByLabel("Votre adresse e-mail").fill(email);
  const depuis = journal.join("").length;
  await page.getByRole("button", { name: "Recevoir mon code" }).or(page.locator("form button[type=submit]")).first().click();
  const code = await codeDe(journal, email, depuis);
  await page.getByLabel("Code à 6 chiffres").fill(code);
  await page.locator("form button[type=submit]").click();
  const champPseudo = page.getByLabel("Le nom affiché aux autres joueurs");
  await champPseudo.or(page.getByRole("link", { name: "Créer une partie" })).or(page.getByLabel("Code reçu de l'hôte (4 caractères)")).first().waitFor();
  if (await champPseudo.isVisible()) {
    await champPseudo.fill(pseudo);
    await page.locator("form button[type=submit]").click();
    await champPseudo.waitFor({ state: "detached" });
  }
  joueur.connecte = true;
}

async function creerPartie({ page }, site, duree) {
  etape(`création d'une partie (${duree})`);
  await page.goto(`${site}/creer`);
  await page.locator(`input[name=duree][value="${duree}"]`).check({ force: true });
  await page.getByRole("button", { name: "Créer la partie" }).click();
  await page.waitForURL(/\/partie\/[^/]+\/attente/);
  await page.getByRole("button", { name: "Copier le lien" }).click();
  const lien = await page.evaluate(() => navigator.clipboard.readText());
  const m = /\/p\/([A-Z0-9]{4})$/.exec(lien);
  assert.ok(m, `lien d'invitation inattendu : ${lien}`);
  return { lien, id: m[1] };
}

async function lancer(hote, ami) {
  etape("lancement");
  await hote.page.reload();
  await hote.page.getByText("Marc").first().waitFor();
  await hote.page.getByRole("button", { name: "Lancer la partie" }).click();
  await hote.page.getByRole("button", { name: "Lancer", exact: true }).click();
  await hote.page.waitForURL(/\/role$/);
  await ami.page.reload();
  await ami.page.waitForURL(/\/partie\/[^/]+\/(role|plan)$/);
  if (!ami.page.url().endsWith("/role")) await ami.page.goto(ami.page.url().replace(/\/plan$/, "/role"));
}

/** Horloge de test : fait avancer la partie (POST /api/test/avancer, banc local seulement) jusqu'à la condition. */
async function avancerJusqua(page, id, condition, { ronde = false } = {}) {
  for (let i = 0; i < 40; i++) {
    const vue = await page.evaluate(async (id) => (await fetch(`/api/parties/${id}/etat`)).json(), id);
    if (condition(vue)) return vue;
    const r = await page.evaluate(async ([id, ronde]) => {
      const res = await fetch("/api/test/avancer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ partie: id, ronde }) });
      return { statut: res.status, corps: await res.json() };
    }, [id, ronde]);
    assert.equal(r.statut, 200, `horloge de test : ${JSON.stringify(r.corps)}`);
    if (r.corps.etat === "finie") await new Promise((ok) => setTimeout(ok, 300));
  }
  throw new Error(`la partie ${id} n'atteint pas l'étape attendue`);
}

async function voirRevelation(page, site, id, nomCoupable) {
  const fin = Date.now() + DELAI;
  for (;;) {
    await page.goto(`${site}/partie/${id}`);
    await page.waitForURL(/\/partie\/[^/]+\/(revelation|plan|role|vote)$/);
    if (page.url().endsWith("/revelation")) break;
    if (Date.now() > fin) throw new Error("révélation non ouverte");
    await new Promise((ok) => setTimeout(ok, 500));
  }
  // Premier crime (une seule variante dans l'exemple) ; les autres crimes : une des vérités écrites.
  await page.locator(".verdict").filter({ hasText: nomCoupable }).first().waitFor();
  await page.getByText(CRIMES[0].variantes[0].modeOperatoire).first().waitFor();
  await sansDefilementLateral(page, "révélation");
  for (const cr of CRIMES.slice(1)) {
    const alternatives = cr.variantes.map((v) => v.modeOperatoire.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    await page.getByText(new RegExp(alternatives.join("|"))).first().waitFor();
  }
}

export async function parcours({ site, hote: emailHote, ami: emailAmi = AMI, journalApi }) {
  const fautes = [], erreurs = [];
  const navigateur = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader"] });
  try {
    const hote = await nouveauJoueur(navigateur, "hôte", site, fautes, erreurs);
    const ami = await nouveauJoueur(navigateur, "ami", site, fautes, erreurs);
    etape("connexion par code");
    await connecter(hote, site, emailHote, "Hélène", journalApi);
    await connecter(ami, site, emailAmi, "Marc", journalApi);

    const soiree = await creerPartie(hote, site, "soiree");
    etape(`l'ami rejoint ${soiree.lien}`);
    await ami.page.goto(soiree.lien);
    await ami.page.getByRole("button", { name: "Rejoindre la partie" }).click();
    await ami.page.waitForURL(/\/attente$/);
    await lancer(hote, ami);

    etape("chacun voit son rôle");
    for (const j of [hote, ami]) {
      await j.page.waitForURL(/\/role$/);
      for (let i = 0; i < 50 && !j.espion.personnage; i++) await new Promise((ok) => setTimeout(ok, 200));
      const nom = SCENARIO.personnages.find((p) => p.id === j.espion.personnage)?.nom;
      assert.ok(nom, `${j.nom} : aucun personnage reçu`);
      await j.page.locator("main h1, main h2, main h3").filter({ hasText: nom }).first().waitFor();
    }

    etape("déplacement et fouille (hôte)");
    const h = hote.page;
    await h.goto(`${site}/partie/${soiree.id}/plan`);
    await h.locator('.zone-piece[aria-label^="Cuisine"]').click();
    await h.getByRole("button", { name: "Y aller (1 action)" }).click();
    await h.getByRole("heading", { name: "Vous êtes : Cuisine" }).waitFor();
    await h.getByRole("link", { name: "Entrer et fouiller" }).click();
    await h.locator(".zone-element[data-element=cuisine-table]").click();
    await h.getByRole("button", { name: "Fouiller (1 action)" }).click();
    await h.getByText("Assiette vide").first().waitFor();

    etape("interrogatoire (IA simulée)");
    await h.goto(`${site}/partie/${soiree.id}/plan`);
    await h.getByRole("button", { name: "Interroger Mamie (1 action)" }).click();
    await h.waitForURL(/\/interrogatoire\/mamie$/);
    const champ = h.locator("form.redaction textarea, form.redaction input").first();
    await champ.fill("Avez-vous vu quelqu'un sortir avec le gâteau ?");
    const reponse = h.waitForResponse((r) => r.url().includes("/questions") && r.request().method() === "POST");
    await h.getByRole("button", { name: "Demander" }).click();
    const rq = await reponse;
    assert.equal(rq.status(), 200, "question à Mamie refusée");
    const texte = (await rq.json()).reponse?.texte;
    assert.ok(texte, "Mamie ne répond rien");
    await h.getByText(texte.slice(0, 40)).first().waitFor();

    etape("message privé entre joueurs");
    await h.goto(`${site}/partie/${soiree.id}/messages`);
    await h.getByRole("link", { name: /Marc/ }).click();
    await h.getByLabel("Message à Marc").fill("J'ai trouvé une assiette vide en cuisine.");
    await h.getByRole("button", { name: "Envoyer" }).click();
    await h.getByText("J'ai trouvé une assiette vide en cuisine.").waitFor();
    await ami.page.goto(`${site}/partie/${soiree.id}/messages`);
    await ami.page.getByText("J'ai trouvé une assiette vide en cuisine.").first().waitFor();

    etape("changement de site (ami : flèches, clavier, déplacement par l'entrée)");
    const a = ami.page;
    await a.goto(`${site}/partie/${soiree.id}/plan`);
    await a.getByRole("button", { name: "Lieu suivant : La boulangerie" }).click();
    await a.getByRole("heading", { name: "La boulangerie", exact: true }).waitFor();
    await a.locator('.zone-piece[aria-label^="Fournil"]').click();
    await a.getByText(/vous arrivez par « Boutique »/).waitFor();
    await a.getByRole("button", { name: "Y aller (1 action)" }).click();
    await a.getByRole("heading", { name: "Vous êtes : Fournil" }).waitFor();
    await a.getByRole("button", { name: "Lieu précédent : La maison" }).focus();
    await a.keyboard.press("ArrowLeft");
    await a.getByRole("heading", { name: "La maison", exact: true }).waitFor();
    await a.getByRole("button", { name: "La boulangerie, vous êtes ici" }).click();
    await a.getByRole("heading", { name: "La boulangerie", exact: true }).waitFor();

    etape("indice montré à l'ami");
    await h.goto(`${site}/partie/${soiree.id}/indices`);
    await h.getByRole("button", { name: "Montrer à…" }).first().click();
    await h.getByRole("button", { name: /^Marc \(/ }).click();
    await ami.page.goto(`${site}/partie/${soiree.id}/indices`);
    await ami.page.getByText("Assiette vide").first().waitFor();

    etape("avancement des tours jusqu'au vote");
    await avancerJusqua(hote.page, soiree.id, (v) => v.partie.phase === "vote");

    etape("votes");
    // Une question par crime : le coupable du premier crime (seule variante) s'il est proposé, sinon le premier choix.
    const coupable = SCENARIO.personnages.find((p) => p.id === CRIMES[0].variantes[0].coupable);
    for (const j of [hote, ami]) {
      await j.page.goto(`${site}/partie/${soiree.id}/vote`);
      for (const [k, cr] of CRIMES.entries()) {
        const nomRadio = `coupable-${cr.id}`;
        await j.page.locator(`input[name=${nomRadio}]`).first().waitFor({ state: "attached" });
        const choix = j.page.locator(`input[name=${nomRadio}][value=${k === 0 ? coupable.id : "personne"}]`);
        await ((await choix.count()) ? choix : j.page.locator(`input[name=${nomRadio}]`).first()).check({ force: true });
        await j.page.locator(`textarea[name=justification-${cr.id}]`).fill("L'assiette est vide et les miettes mènent au jardin.");
      }
      await sansDefilementLateral(j.page, "vote");
      await j.page.getByRole("button", { name: "Voter" }).click();
      await j.page.getByText(/Votre vote est enregistré|Les votes sont clos|Le vote est clos/).first().waitFor();
    }

    etape("révélation affichée aux deux");
    for (const j of [hote, ami]) await voirRevelation(j.page, site, soiree.id, coupable.nom);
    // Auto-contrôle de l'espion : la révélation, elle, contient la vérité et doit être reconnue comme telle.
    const rev = await ami.page.evaluate(async (id) => (await fetch(`/api/parties/${id}/revelation`)).text(), soiree.id);
    assert.ok(fautesDans(rev, true, ami.espion).length >= 3, "l'espion de confidentialité ne reconnaît pas la vérité");
    for (const j of [hote, ami]) assert.ok(j.espion.reponses > 20, `${j.nom} : trop peu de réponses relues (${j.espion.reponses})`);

    etape("partie de 3 jours qui avance seule (tâche planifiée, horloge de test)");
    const longue = await creerPartie(hote, site, "3j");
    await ami.page.goto(longue.lien);
    await ami.page.getByRole("button", { name: "Rejoindre la partie" }).click();
    await ami.page.waitForURL(/\/attente$/);
    await lancer(hote, ami);
    await avancerJusqua(hote.page, longue.id, (v) => v.partie.phase === "revelation" || v.partie.etat === "finie", { ronde: true });
    for (const j of [hote, ami]) await voirRevelation(j.page, site, longue.id, coupable.nom);
  } finally {
    await navigateur.close();
  }
  assert.deepEqual(erreurs, [], "erreurs dans la console");
  assert.deepEqual(fautes, [], "la vérité du scénario a fuité avant la révélation");
}
