// Lot F : journal, réglages d'alertes, lien de désinscription signé, e-mail du récit (un par jour et par partie).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { creerBanc, fauxBrevo } from "./outils/api.mjs";
import { apresTour, jetonDesinscription, lireJeton } from "../worker/src/alertes.js";
import { traiter } from "../worker/src/routes.js";

const exemple = () => JSON.parse(readFileSync(new URL("../scenarios/exemple.json", import.meta.url), "utf8"));
const REGLAGES = { scenario: "exemple", mode: "suspects", duree: "3j", ton: "humour", difficulte: "normale" };
const H = 3_600_000;
// 27/11/2026 10 h à Paris (9 h UTC) ; 22 h 30 le même jour ; 0 h 30 le lendemain (heure de Paris).
const MATIN = Date.UTC(2026, 10, 27, 9), SOIR = Date.UTC(2026, 10, 27, 21, 30), LENDEMAIN = Date.UTC(2026, 10, 27, 23, 30);

/** Partie lancée à deux (Brevo simulé pendant le lancement). */
async function partieLancee(duree = "3j") {
  const banc = creerBanc({ partieReelle: true });
  await banc.scenario(exemple());
  const hote = await banc.connecter("hote@exemple.test", { role: "hote", pseudo: "Hôtesse" });
  const ami = await banc.connecter("ami@exemple.test", { pseudo: "Albert", ip: "203.0.113.100" });
  const { corps: { partie: p } } = await hote.post("/api/parties", { ...REGLAGES, duree });
  assert.equal((await ami.post(`/api/parties/${p.id}/rejoindre`)).statut, 200);
  const brevo = fauxBrevo();
  try { assert.equal((await hote.post(`/api/parties/${p.id}/lancer`)).statut, 200); } finally { brevo.restaurer(); }
  const partie = (etat = "en_cours", tour = 2, partis = []) => ({ id: p.id, titre: p.titre, etat, phase: "jeu", tour, nbTours: 3, prochainTourLe: null,
    joueurs: [hote, ami].map((c) => ({ compteId: c.compte.id, pseudo: c.compte.pseudo, parti: partis.includes(c) })) });
  const recits = (tour = 1) => [hote, ami].map((c) => ({ compteId: c.compte.id, pseudo: "x", tour, texte: `Récit de ${c.compte.email} au tour ${tour}.` }));
  return { banc, hote, ami, p, partie, recits };
}

async function envoisDe(f) {
  const brevo = fauxBrevo();
  try { await f(); } finally { brevo.restaurer(); }
  return brevo.emails;
}

test("e-mail du récit : texte personnel, liens, au plus un par jour et par partie", async () => {
  const { banc, partie, recits } = await partieLancee();
  const env = banc.env;
  let e = await envoisDe(() => apresTour(env, partie(), recits(1), { maintenant: MATIN }));
  assert.equal(e.length, 2);
  const pourAmi = e.find((x) => x.to[0].email === "ami@exemple.test");
  assert.match(pourAmi.textContent, /Récit de ami@exemple\.test au tour 1\./);
  assert.ok(!pourAmi.textContent.includes("hote@exemple.test"), "chacun reçoit son propre récit");
  assert.ok(pourAmi.textContent.includes(`https://jeu.exemple.test/partie/${partie().id}/journal`));
  assert.match(pourAmi.htmlContent, /api\/desinscription\?jeton=/);

  e = await envoisDe(() => apresTour(env, partie(), recits(2), { maintenant: SOIR }));
  assert.equal(e.length, 0, "deuxième tour le même jour (heure de Paris) : pas d'e-mail");
  e = await envoisDe(() => apresTour(env, partie("finie", 3), [], { maintenant: SOIR }));
  assert.equal(e.length, 0, "la révélation compte dans la même limite");
  e = await envoisDe(() => apresTour(env, partie("finie", 3), [], { maintenant: LENDEMAIN }));
  assert.equal(e.length, 2, "minuit passé à Paris : nouveau jour");
  assert.match(e[0].subject, /vérité est révélée/);
  assert.ok(e[0].textContent.includes(`/partie/${partie().id}/revelation`));
});

test("plusieurs tours le même jour par le vrai moteur : un seul e-mail par joueur", async () => {
  const { banc, p } = await partieLancee();
  const stub = banc.env.PARTIE.get(banc.env.PARTIE.idFromName(p.id));
  const e = await envoisDe(async () => {
    let t = Date.now() + 48 * H;
    for (let i = 0; i < 2; i++) { t = Math.max(t, (await stub.avancer(t)) ?? t) + 1000; }
  });
  assert.equal(e.length, 2, JSON.stringify(e.map((x) => x.subject)));
  assert.deepEqual(e.map((x) => x.to[0].email).sort(), ["ami@exemple.test", "hote@exemple.test"]);
});

test("joueur parti, réglage coupé, envoi en échec : pas d'e-mail, le tour continue", async () => {
  const { banc, hote, ami, p, partie, recits } = await partieLancee();
  const r = await ami.patch(`/api/parties/${p.id}/alertes`, { email: false });
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.deepEqual(r.corps.alertes, { email: false, notif: false });
  assert.equal((await ami.patch(`/api/parties/${p.id}/alertes`, { email: "non" })).statut, 400);
  assert.equal((await ami.patch(`/api/parties/${p.id}/alertes`, {})).statut, 400);
  let e = await envoisDe(() => apresTour(banc.env, partie("en_cours", 2, [hote]), recits(1), { maintenant: MATIN }));
  assert.equal(e.length, 0, "ami a coupé, hôte est parti");

  const brevo = fauxBrevo({ statut: 500 });
  try { await apresTour(banc.env, partie(), recits(1), { maintenant: MATIN }); } finally { brevo.restaurer(); }
  assert.equal(brevo.emails.length, 1, "tenté pour l'hôte");
  e = await envoisDe(() => apresTour(banc.env, partie(), recits(2), { maintenant: SOIR }));
  assert.equal(e.length, 1, "un envoi refusé ne consomme pas le créneau du jour");
});

test("mode Soirée : aucun e-mail de récit ni de révélation", async () => {
  const { banc, partie, recits } = await partieLancee("soiree");
  const e = await envoisDe(async () => {
    await apresTour(banc.env, partie(), recits(1), { maintenant: MATIN });
    await apresTour(banc.env, partie("finie", 5), [], { maintenant: LENDEMAIN });
  });
  assert.equal(e.length, 0);
});

test("lien de désinscription : coupe les e-mails de la partie ; jeton falsifié refusé", async () => {
  const { banc, hote, ami, p, partie, recits } = await partieLancee();
  const brut = (chemin) => traiter(new Request(`https://jeu.exemple.test${chemin}`), banc.env, banc.ctx);
  const e = await envoisDe(() => apresTour(banc.env, partie(), recits(1), { maintenant: MATIN }));
  const lien = e.find((x) => x.to[0].email === "ami@exemple.test").textContent.match(/https:\/\/jeu\.exemple\.test(\/api\/desinscription\?jeton=\S+)/)[1];
  const jeton = decodeURIComponent(lien.split("jeton=")[1]);
  assert.deepEqual(await lireJeton(banc.env, jeton), { partieId: p.id, compteId: ami.compte.id });

  const [pp, cc, sig] = jeton.split(".");
  const autre = await jetonDesinscription(banc.env, p.id, "un-autre-compte");
  for (const faux of [`${pp}.${cc}.${sig.slice(0, -2)}AA`, `${pp}.${hote.compte.id}.${sig}`, `${pp}.${cc}.${autre.split(".")[2]}`, "n'importe.quoi", ""]) {
    const r = await brut(`/api/desinscription?jeton=${encodeURIComponent(faux)}`);
    assert.equal(r.status, 400, faux);
    assert.match(await r.text(), /Lien invalide/);
  }
  assert.equal(await banc.env.DB.prepare("SELECT alerte_email FROM participations WHERE compte_id = ?1").bind(ami.compte.id).first("alerte_email"), 1);

  const res = await brut(lien);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/html/);
  assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
  const html = await res.text();
  assert.match(html, /E-mails coupés/);
  assert.ok(!/<script/i.test(html));
  assert.equal(await banc.env.DB.prepare("SELECT alerte_email FROM participations WHERE compte_id = ?1").bind(ami.compte.id).first("alerte_email"), 0);
  const suite = await envoisDe(() => apresTour(banc.env, partie(), recits(2), { maintenant: LENDEMAIN }));
  assert.deepEqual(suite.map((x) => x.to[0].email), ["hote@exemple.test"]);
  // Le secret est tiré une seule fois et gardé en base, jamais dans le dépôt.
  assert.equal((await banc.env.DB.prepare("SELECT COUNT(*) AS n FROM configuration").first("n")), 1);
});

test("journal : récits du joueur et état de ses alertes ; refusé à un non-inscrit", async () => {
  const { banc, ami, p } = await partieLancee();
  const stub = banc.env.PARTIE.get(banc.env.PARTIE.idFromName(p.id));
  await envoisDe(() => stub.avancer(Date.now() + 48 * H));
  const r = await ami.get(`/api/parties/${p.id}/journal`);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.ok(r.corps.tours.length >= 1 && typeof r.corps.tours[0].recit === "string");
  assert.deepEqual(r.corps.alertes, { email: true, notif: false });
  const intrus = await banc.connecter("intrus@exemple.test", { pseudo: "Intrus", ip: "203.0.113.101" });
  assert.equal((await intrus.get(`/api/parties/${p.id}/journal`)).statut, 403);
  assert.equal((await intrus.patch(`/api/parties/${p.id}/alertes`, { email: false })).statut, 403);
  assert.equal((await banc.client().get(`/api/parties/${p.id}/journal`)).statut, 401);
});
