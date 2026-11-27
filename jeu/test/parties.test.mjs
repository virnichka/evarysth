// Lot A : parcours complet (code → session → pseudo → création → invitation → rejoindre → lancer), salle d'attente,
// lancement (faux Durable Object), e-mails de lancement, suppression de compte, scénarios et administration.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { creerBanc, fauxBrevo } from "./outils/api.mjs";
import { ALPHABET_CODE, codePartie } from "../worker/src/parties.js";

const exemple = () => JSON.parse(readFileSync(new URL("../scenarios/exemple.json", import.meta.url), "utf8"));
const REGLAGES_OK = { scenario: "exemple", mode: "suspects", duree: "3j", ton: "humour", difficulte: "normale" };

async function banc3() {
  const banc = creerBanc();
  await banc.scenario(exemple());
  const hote = await banc.connecter("hote@exemple.test", { role: "hote", pseudo: "Hôtesse" });
  return { banc, hote };
}

test("code de partie : 4 caractères sans 0/O/1/I", () => {
  assert.equal(ALPHABET_CODE.length, 32);
  assert.ok(!/[0O1I]/.test(ALPHABET_CODE));
  for (let i = 0; i < 200; i++) assert.match(codePartie(), /^[2-9A-HJ-NP-Z]{4}$/);
});

test("parcours complet : création, invitation, rejoindre, lancer", async () => {
  const { banc, hote } = await banc3();
  const brevo = fauxBrevo();
  try {
    assert.equal((await hote.post("/api/parties", { ...REGLAGES_OK, rythme: "turbo" })).statut, 400);
    const cree = await hote.post("/api/parties", { ...REGLAGES_OK, heureRecit: "21:30", maxJoueurs: 3 });
    assert.equal(cree.statut, 200, JSON.stringify(cree.corps));
    const p = cree.corps.partie;
    assert.match(p.id, /^[2-9A-HJ-NP-Z]{4}$/);
    assert.equal(p.titre, "Le gâteau disparu");
    assert.equal(p.etat, "attente");
    assert.equal(p.nbInscrits, 1);
    assert.equal(p.nbTours, 3);
    assert.deepEqual(p.hote, { compteId: hote.compte.id, pseudo: "Hôtesse" });
    assert.deepEqual(p.reglages, { mode: "suspects", duree: "3j", rythme: "auto", ton: "humour", difficulte: "normale", heureRecit: "21:30", fuseau: "Europe/Paris", maxJoueurs: 3 });

    // Invitation publique : sans connexion, sans données personnelles hormis les pseudos.
    const inv = await banc.client().get(`/api/invitations/${p.id.toLowerCase()}`);
    assert.equal(inv.statut, 200);
    assert.deepEqual(inv.corps, { titre: "Le gâteau disparu", accroche: exemple().fiche.accroche, hote: "Hôtesse", inscrits: ["Hôtesse"], etat: "attente", identites: false });
    assert.ok(!JSON.stringify(inv.corps).includes("@"));
    assert.equal((await banc.client().get("/api/invitations/ZZZZ")).statut, 404);

    // Un ami : e-mail → code → pseudo → rejoindre.
    const ami = await banc.connecter("ami@exemple.test", { ip: "203.0.113.7" });
    assert.equal((await ami.get(`/api/parties/${p.id}`)).statut, 403, "détail visible sans être inscrit");
    assert.equal((await ami.post(`/api/parties/${p.id}/rejoindre`)).statut, 200);
    assert.equal((await ami.post(`/api/parties/${p.id}/rejoindre`)).corps.partie.nbInscrits, 2, "rejoindre deux fois");
    const sansPseudo = await hote.post(`/api/parties/${p.id}/lancer`);
    assert.equal(sansPseudo.statut, 400);
    assert.match(sansPseudo.corps.erreur.message, /pseudo/);
    assert.equal((await ami.patch("/api/moi", { pseudo: "hôtesse" })).statut, 409, "pseudo en double dans la partie");
    assert.equal((await ami.patch("/api/moi", { pseudo: "Albert" })).statut, 200);

    const det = await ami.get(`/api/parties/${p.id}`);
    assert.deepEqual(det.corps.inscrits, [
      { compteId: hote.compte.id, pseudo: "Hôtesse", hote: true, identite: null },
      { compteId: ami.compte.id, pseudo: "Albert", hote: false, identite: null },
    ]);
    assert.deepEqual((await ami.get("/api/parties")).corps.parties.map((x) => x.id), [p.id]);

    // Pseudo déjà pris au moment de rejoindre.
    const homonyme = await banc.connecter("homonyme@exemple.test", { pseudo: "ALBERT", ip: "203.0.113.8" });
    assert.equal((await homonyme.post(`/api/parties/${p.id}/rejoindre`)).statut, 409);

    // Lancer : réservé à l'hôte de la partie.
    assert.equal((await ami.post(`/api/parties/${p.id}/lancer`)).statut, 403);
    const autreHote = await banc.connecter("autre@exemple.test", { role: "hote", ip: "203.0.113.9" });
    assert.equal((await autreHote.post(`/api/parties/${p.id}/lancer`)).statut, 403);
    assert.equal((await hote.post(`/api/parties/${p.id}/lancer`, { attribution: { [ami.compte.id]: "inconnu" } })).statut, 400);

    banc.env.DB.sqlite.prepare("UPDATE participations SET alerte_email = 0 WHERE compte_id = ?").run(hote.compte.id);
    const avant = Date.now();
    const l = await hote.post(`/api/parties/${p.id}/lancer`);
    assert.equal(l.statut, 200, JSON.stringify(l.corps));
    assert.equal(l.corps.partie.etat, "en_cours");
    assert.ok(l.corps.partie.prochainTourLe >= avant + 3_600_000);
    const [appel] = banc.env.PARTIE.appels;
    assert.equal(appel.id, `id:${p.id}`);
    assert.equal(appel.methode, "initialiser");
    assert.deepEqual(appel.init.partie, { id: p.id, titre: "Le gâteau disparu", scenario: "exemple", hoteId: hote.compte.id });
    assert.equal(appel.init.scenario.verite.coupable, exemple().verite.coupable, "le Durable Object reçoit le scénario complet");
    assert.deepEqual(appel.init.joueurs, [{ compteId: hote.compte.id, pseudo: "Hôtesse" }, { compteId: ami.compte.id, pseudo: "Albert" }]);
    assert.equal(appel.init.reglages.duree, "3j");
    const ligne = banc.env.DB.sqlite.prepare("SELECT etat, lance_le, prochain_tour_le FROM parties").get();
    assert.equal(ligne.etat, "en_cours");
    assert.ok(ligne.lance_le >= avant);
    assert.equal(ligne.prochain_tour_le, l.corps.partie.prochainTourLe);

    // E-mail de lancement aux inscrits qui le veulent (l'hôte l'a coupé).
    assert.deepEqual(brevo.emails.map((e) => e.to[0].email), ["ami@exemple.test"]);
    assert.ok(brevo.emails[0].textContent.includes(`https://jeu.exemple.test/p/${p.id}`));
    assert.ok(brevo.emails[0].htmlContent.includes(`https://jeu.exemple.test/p/${p.id}`));

    // Après lancement : plus personne ne rejoint, ne lance ni n'est exclu.
    assert.equal((await homonyme.post(`/api/parties/${p.id}/rejoindre`)).corps.erreur.code, "partie_lancee");
    assert.equal((await hote.post(`/api/parties/${p.id}/lancer`)).corps.erreur.code, "partie_lancee");
    assert.equal((await hote.post(`/api/parties/${p.id}/exclure`, { compteId: ami.compte.id })).corps.erreur.code, "partie_lancee");
    assert.equal(banc.env.PARTIE.appels.length, 1);
  } finally { brevo.restaurer(); }
});

test("création : seules les combinaisons permises par le scénario et la V1", async () => {
  const { banc, hote } = await banc3();
  const refus = async (corps) => (await hote.post("/api/parties", { ...REGLAGES_OK, ...corps })).statut;
  assert.equal(await refus({ mode: "equipe" }), 400, "mode hors V1 / hors scénario");
  assert.equal(await refus({ duree: "5j" }), 400, "durée hors V1");
  assert.equal(await refus({ ton: "inconnu" }), 400);
  assert.equal(await refus({ heureRecit: "25:00" }), 400);
  assert.equal(await refus({ maxJoueurs: 4 }), 400, "au-delà du max du scénario (3)");
  assert.equal(await refus({ maxJoueurs: 1 }), 400);
  assert.equal(await refus({ scenario: "absent" }), 404);
  const s = exemple();
  s.id = "prive-d-un-autre";
  await banc.scenario(s, "prive");
  assert.equal(await refus({ scenario: "prive-d-un-autre" }), 404, "scénario privé d'un autre");
  const d = await hote.post("/api/parties", { scenario: "exemple" });
  assert.equal(d.statut, 200, "valeurs par défaut");
  assert.equal(d.corps.partie.reglages.maxJoueurs, 3);
});

test("salle d'attente : partie pleine, exclusion, minimum de joueurs", async () => {
  const { banc, hote } = await banc3();
  const { corps: { partie: p } } = await hote.post("/api/parties", { ...REGLAGES_OK, maxJoueurs: 2 });
  assert.equal((await hote.post(`/api/parties/${p.id}/lancer`)).statut, 400, "seul, l'hôte ne lance pas");
  const a = await banc.connecter("a@exemple.test", { pseudo: "A", ip: "203.0.113.20" });
  const b = await banc.connecter("b@exemple.test", { pseudo: "B", ip: "203.0.113.21" });
  assert.equal((await a.post(`/api/parties/${p.id}/rejoindre`)).statut, 200);
  assert.equal((await b.post(`/api/parties/${p.id}/rejoindre`)).corps.erreur.code, "partie_pleine");
  assert.equal((await a.post(`/api/parties/${p.id}/exclure`, { compteId: hote.compte.id })).statut, 403, "un joueur n'exclut pas");
  assert.equal((await hote.post(`/api/parties/${p.id}/exclure`, { compteId: hote.compte.id })).statut, 400);
  assert.equal((await hote.post(`/api/parties/${p.id}/exclure`, { compteId: a.compte.id })).statut, 204);
  assert.equal((await a.post(`/api/parties/${p.id}/rejoindre`)).statut, 403, "un exclu ne revient pas");
  assert.equal((await a.get(`/api/parties/${p.id}`)).statut, 403);
  assert.equal((await b.post(`/api/parties/${p.id}/rejoindre`)).statut, 200);
  assert.deepEqual((await banc.client().get(`/api/invitations/${p.id}`)).corps.inscrits, ["Hôtesse", "B"]);
});

test("lancement : attribution des personnages, échec du Durable Object sans effet", async () => {
  const { banc, hote } = await banc3();
  const { corps: { partie: p } } = await hote.post("/api/parties", REGLAGES_OK);
  const a = await banc.connecter("a@exemple.test", { pseudo: "A", ip: "203.0.113.30" });
  await a.post(`/api/parties/${p.id}/rejoindre`);
  const jouables = exemple().personnages.filter((x) => x.jouable).map((x) => x.id);
  assert.equal((await hote.post(`/api/parties/${p.id}/lancer`, { attribution: { [a.compte.id]: jouables[0], [hote.compte.id]: jouables[0] } })).statut, 400, "personnage en double");

  const vrai = banc.env.PARTIE.get;
  banc.env.PARTIE.get = () => ({ initialiser: async () => { throw new Error("panne"); } });
  const err = console.error; console.error = () => {};
  try { assert.equal((await hote.post(`/api/parties/${p.id}/lancer`)).statut, 500); } finally { console.error = err; }
  assert.deepEqual({ ...banc.env.DB.sqlite.prepare("SELECT etat, lance_le FROM parties").get() }, { etat: "attente", lance_le: null });
  banc.env.PARTIE.get = vrai;
  const brevo = fauxBrevo();
  try {
    const l = await hote.post(`/api/parties/${p.id}/lancer`, { attribution: { [a.compte.id]: jouables[0] } });
    assert.equal(l.statut, 200);
    assert.deepEqual(banc.env.PARTIE.appels[0].init.joueurs[1], { compteId: a.compte.id, pseudo: "A", personnage: jouables[0] });
  } finally { brevo.restaurer(); }
});

test("identités : saisie en rejoignant ou dans la salle d'attente, doublon refusé, requise au lancement, transmise à la partie", async () => {
  const banc = creerBanc();
  await banc.scenario({ ...exemple(), fiche: { ...exemple().fiche, identites: true } });
  const hote = await banc.connecter("hote@exemple.test", { role: "hote", pseudo: "Hôtesse" });
  const { corps: { partie: p } } = await hote.post("/api/parties", REGLAGES_OK);
  assert.equal(p.identites, true);
  assert.equal((await banc.client("203.0.113.41").get(`/api/invitations/${p.id}`)).corps.identites, true);
  const a = await banc.connecter("a@exemple.test", { pseudo: "A", ip: "203.0.113.40" });
  const paul = { prenom: "  Paul ", nom: "Martin", genre: "m" };
  assert.equal((await a.post(`/api/parties/${p.id}/rejoindre`, { identite: { prenom: "", genre: "m" } })).statut, 400);
  assert.equal((await a.post(`/api/parties/${p.id}/rejoindre`, { identite: { prenom: "Paul", genre: "x" } })).statut, 400);
  assert.equal((await a.post(`/api/parties/${p.id}/rejoindre`, { identite: paul })).statut, 200);
  assert.equal((await hote.post(`/api/parties/${p.id}/lancer`)).statut, 400, "l'hôte n'a pas d'identité");
  assert.equal((await hote.put(`/api/parties/${p.id}/identite`, { identite: { prenom: "paul", nom: "MARTIN", genre: "m" } })).statut, 409, "même prénom et nom");
  const r = await hote.put(`/api/parties/${p.id}/identite`, { identite: { prenom: "Claire", genre: "f" } });
  assert.deepEqual(r.corps, { identite: { prenom: "Claire", nom: "", genre: "f" } });
  const d = (await a.get(`/api/parties/${p.id}`)).corps.inscrits;
  assert.deepEqual(d.map((i) => i.identite), [{ prenom: "Claire", nom: "", genre: "f" }, { prenom: "Paul", nom: "Martin", genre: "m" }]);
  assert.deepEqual((await a.get("/api/moi")).corps.compte.reglages.identite, { prenom: "Paul", nom: "Martin", genre: "m" }, "retenue pour la suivante");
  const brevo = fauxBrevo();
  try { assert.equal((await hote.post(`/api/parties/${p.id}/lancer`)).statut, 200); } finally { brevo.restaurer(); }
  assert.deepEqual(banc.env.PARTIE.appels[0].init.joueurs.map((j) => j.identite?.prenom), ["Claire", "Paul"]);
  assert.equal((await a.put(`/api/parties/${p.id}/identite`, { identite: paul })).corps.erreur.code, "partie_lancee");
});

test("suppression du compte : parties non lancées quittées, « Joueur parti » dans les parties lancées", async () => {
  const { banc, hote } = await banc3();
  const brevo = fauxBrevo();
  try {
    const { corps: { partie: lancee } } = await hote.post("/api/parties", REGLAGES_OK);
    const { corps: { partie: attente } } = await hote.post("/api/parties", REGLAGES_OK);
    const a = await banc.connecter("parti@exemple.test", { pseudo: "Partant", ip: "203.0.113.40" });
    await a.post(`/api/parties/${lancee.id}/rejoindre`);
    await a.post(`/api/parties/${attente.id}/rejoindre`);
    await hote.post(`/api/parties/${lancee.id}/lancer`);
    assert.equal((await a.del("/api/moi")).statut, 204);
    assert.equal((await a.get("/api/moi")).statut, 401);
    const det = await hote.get(`/api/parties/${lancee.id}`);
    assert.deepEqual(det.corps.inscrits.map((i) => i.pseudo), ["Hôtesse", "Joueur parti"]);
    assert.deepEqual((await hote.get(`/api/parties/${attente.id}`)).corps.inscrits.map((i) => i.pseudo), ["Hôtesse"]);
    assert.equal(banc.env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM comptes WHERE email LIKE '%parti@%'").get().n, 0, "e-mail conservé");
    assert.deepEqual(banc.env.PARTIE.appels.filter((x) => x.methode === "quitter").map((x) => [x.id, x.compteId]), [[`id:${lancee.id}`, a.compte.id]]);

    // L'hôte qui part : sa partie en attente disparaît, la partie lancée garde un hôte « Joueur parti ».
    assert.equal((await hote.del("/api/moi")).statut, 204);
    assert.equal(banc.env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM parties").get().n, 1);
    assert.equal((await banc.client().get(`/api/invitations/${lancee.id}`)).corps.hote, "Joueur parti");
    // On peut se réinscrire avec la même adresse : nouveau compte.
    const revenu = await banc.connecter("parti@exemple.test", { ip: "203.0.113.41" });
    assert.notEqual(revenu.compte.id, a.compte.id);
  } finally { brevo.restaurer(); }
});

test("administration : arrêter une partie, déposer un scénario, scénarios visibles", async () => {
  const { banc, hote } = await banc3();
  const admin = await banc.connecter("admin@exemple.test", { role: "admin", ip: "203.0.113.50" });
  const { corps: { partie: p } } = await hote.post("/api/parties", REGLAGES_OK);
  assert.equal((await hote.post(`/api/admin/parties/${p.id}/arreter`)).statut, 403);
  const arr = await admin.post(`/api/admin/parties/${p.id}/arreter`);
  assert.equal(arr.corps.partie.etat, "arretee");
  assert.equal((await admin.post(`/api/admin/parties/${p.id}/arreter`)).statut, 409);

  const s = exemple();
  s.id = "gateau-bis";
  assert.equal((await hote.put("/api/admin/scenarios/gateau-bis", s)).statut, 403);
  assert.equal((await admin.put("/api/admin/scenarios/autre-id", s)).statut, 400);
  const casse = structuredClone(s); delete casse.verite;
  const refus = await admin.put("/api/admin/scenarios/gateau-bis", casse);
  assert.equal(refus.statut, 400);
  assert.ok(refus.corps.erreur.details.some((e) => e.includes("verite")));
  const ok = await admin.put("/api/admin/scenarios/gateau-bis", s);
  assert.equal(ok.statut, 200, JSON.stringify(ok.corps));
  assert.equal(ok.corps.scenario.visibilite, "prive");
  assert.ok(!JSON.stringify(ok.corps).includes('"verite"'));
  const ligne = banc.env.DB.sqlite.prepare("SELECT titre, fiche, contenu, proprietaire_id FROM scenarios WHERE id = 'gateau-bis'").get();
  assert.equal(JSON.parse(ligne.contenu).verite.coupable, s.verite.coupable);
  assert.equal(ligne.proprietaire_id, admin.compte.id);

  const ids = async (c) => (await c.get("/api/scenarios")).corps.scenarios.map((x) => x.id).sort();
  assert.deepEqual(await ids(hote), ["exemple"], "scénario privé de l'admin visible par un hôte");
  assert.deepEqual(await ids(admin), ["exemple", "gateau-bis"]);
  const scen = (await hote.get("/api/scenarios")).corps.scenarios[0];
  assert.deepEqual(Object.keys(scen), ["id", "fiche"]);
  assert.ok(!JSON.stringify(scen).includes("coupable"));

  s.fiche.titre = "Le gâteau disparu (bis)";
  assert.equal((await admin.put("/api/admin/scenarios/gateau-bis?visibilite=hotes", s)).corps.scenario.visibilite, "hotes");
  assert.deepEqual(await ids(hote), ["exemple", "gateau-bis"]);
  assert.equal((await admin.put("/api/admin/scenarios/gateau-bis", s)).corps.scenario.visibilite, "hotes", "visibilité conservée");
  assert.equal((await admin.put("/api/admin/scenarios/gateau-bis?visibilite=tous", s)).statut, 400);
});

test("course au lancement : pendant l'appel au Durable Object, rejoindre, exclure et changer de pseudo sont refusés", async () => {
  const { banc, hote } = await banc3();
  const { corps: { partie: p } } = await hote.post("/api/parties", REGLAGES_OK);
  const a = await banc.connecter("a@exemple.test", { pseudo: "A", ip: "203.0.113.60" });
  const tard = await banc.connecter("tard@exemple.test", { pseudo: "Tard", ip: "203.0.113.61" });
  await a.post(`/api/parties/${p.id}/rejoindre`);
  const pendant = {};
  const vrai = banc.env.PARTIE.get;
  banc.env.PARTIE.get = (id) => ({
    initialiser: async (init) => {
      pendant.rejoindre = await tard.post(`/api/parties/${p.id}/rejoindre`);
      pendant.exclure = await hote.post(`/api/parties/${p.id}/exclure`, { compteId: a.compte.id });
      pendant.pseudo = await a.patch("/api/moi", { pseudo: "Autre" });
      pendant.lancer = await hote.post(`/api/parties/${p.id}/lancer`);
      return vrai(id).initialiser(init);
    },
  });
  const brevo = fauxBrevo();
  try {
    const l = await hote.post(`/api/parties/${p.id}/lancer`);
    assert.equal(l.statut, 200, JSON.stringify(l.corps));
  } finally { brevo.restaurer(); }
  for (const k of ["rejoindre", "exclure", "pseudo", "lancer"]) assert.equal(pendant[k].corps.erreur.code, "partie_lancee", k);
  assert.deepEqual(banc.env.PARTIE.appels[0].init.joueurs.map((j) => j.pseudo), ["Hôtesse", "A"]);
  assert.equal(banc.env.PARTIE.appels.length, 1);
  assert.equal((await a.patch("/api/moi", { pseudo: "Autre" })).statut, 200, "pseudo libre une fois la partie lancée");
});

test("arrêt par l'admin pendant le lancement : 409, partie arrêtée, aucun e-mail", async () => {
  const { banc, hote } = await banc3();
  const admin = await banc.connecter("admin@exemple.test", { role: "admin", ip: "203.0.113.70" });
  const { corps: { partie: p } } = await hote.post("/api/parties", REGLAGES_OK);
  const a = await banc.connecter("a@exemple.test", { pseudo: "A", ip: "203.0.113.71" });
  await a.post(`/api/parties/${p.id}/rejoindre`);
  const vrai = banc.env.PARTIE.get;
  banc.env.PARTIE.get = (id) => ({
    initialiser: async (init) => {
      assert.equal((await admin.post(`/api/admin/parties/${p.id}/arreter`)).statut, 200);
      return vrai(id).initialiser(init);
    },
  });
  const brevo = fauxBrevo();
  try {
    const l = await hote.post(`/api/parties/${p.id}/lancer`);
    assert.equal(l.statut, 409);
    assert.equal(brevo.emails.length, 0);
  } finally { brevo.restaurer(); }
  assert.equal(banc.env.DB.sqlite.prepare("SELECT etat FROM parties").get().etat, "arretee");
});

test("plafond par IP sur les invitations et les inscriptions ; dernier admin", async () => {
  const { banc, hote } = await banc3();
  const { corps: { partie: p } } = await hote.post("/api/parties", REGLAGES_OK);
  const curieux = banc.client("198.51.100.77");
  for (let i = 0; i < 30; i++) assert.notEqual((await curieux.get(`/api/invitations/${i % 2 ? p.id : "ZZZZ"}`)).statut, 429);
  assert.equal((await curieux.get(`/api/invitations/${p.id}`)).statut, 429);
  assert.equal((await banc.client("198.51.100.78").get(`/api/invitations/${p.id}`)).statut, 200);
  banc.env.DB.sqlite.prepare("UPDATE limites SET le = le - 600001").run();
  assert.equal((await curieux.get(`/api/invitations/${p.id}`)).statut, 200, "fenêtre de 10 minutes");

  const admin = await banc.connecter("admin@exemple.test", { role: "admin", ip: "203.0.113.80" });
  assert.equal((await admin.del("/api/moi")).statut, 403, "dernier administrateur supprimé");
  await admin.post("/api/admin/hotes", { email: "second@exemple.test" });
  banc.env.DB.sqlite.prepare("UPDATE comptes SET role = 'admin' WHERE email = 'second@exemple.test'").run();
  assert.equal((await admin.del("/api/moi")).statut, 204);
});

test("Durable Object : erreur métier renvoyée { erreur }, réponse sans échéance, quitter absent", async () => {
  const { banc, hote } = await banc3();
  const { corps: { partie: p } } = await hote.post("/api/parties", REGLAGES_OK);
  const a = await banc.connecter("a@exemple.test", { pseudo: "A", ip: "203.0.113.90" });
  await a.post(`/api/parties/${p.id}/rejoindre`);
  const vrai = banc.env.PARTIE.get;
  banc.env.PARTIE.get = () => ({ initialiser: async () => ({ erreur: { code: "requete_invalide", message: "Personnage inconnu" } }) });
  const r = await hote.post(`/api/parties/${p.id}/lancer`);
  assert.equal(r.statut, 400);
  assert.equal(r.corps.erreur.message, "Personnage inconnu");
  assert.deepEqual({ ...banc.env.DB.sqlite.prepare("SELECT etat, lance_le FROM parties").get() }, { etat: "attente", lance_le: null });
  banc.env.PARTIE.get = () => ({ initialiser: async () => ({}) });
  const err = console.error; console.error = () => {};
  try {
    assert.equal((await hote.post(`/api/parties/${p.id}/lancer`)).statut, 500, "en_cours sans prochainTourLe");
    assert.equal(banc.env.DB.sqlite.prepare("SELECT etat FROM parties").get().etat, "attente");
    banc.env.PARTIE.get = vrai;
    const brevo = fauxBrevo();
    try { assert.equal((await hote.post(`/api/parties/${p.id}/lancer`)).statut, 200); } finally { brevo.restaurer(); }
    banc.env.PARTIE.get = () => ({}); // quitter pas encore livré : la suppression aboutit quand même
    assert.equal((await a.del("/api/moi")).statut, 204);
  } finally { console.error = err; }
  assert.equal((await hote.get(`/api/parties/${p.id}`)).corps.inscrits[1].pseudo, "Joueur parti");
});

test("avec le vrai moteur du lot B : lancer → initialiser → GET /etat, puis suppression d'un joueur (quitter)", async () => {
  const banc = creerBanc({ partieReelle: true });
  await banc.scenario(exemple());
  const hote = await banc.connecter("hote@exemple.test", { role: "hote", pseudo: "Hôtesse" });
  const ami = await banc.connecter("ami@exemple.test", { pseudo: "Albert", ip: "203.0.113.100" });
  const { corps: { partie: p } } = await hote.post("/api/parties", { ...REGLAGES_OK, duree: "soiree" });
  assert.equal((await ami.post(`/api/parties/${p.id}/rejoindre`)).statut, 200);
  const brevo = fauxBrevo();
  let l;
  try { l = await hote.post(`/api/parties/${p.id}/lancer`); } finally { brevo.restaurer(); }
  assert.equal(l.statut, 200, JSON.stringify(l.corps));
  assert.equal(l.corps.partie.etat, "en_cours");
  assert.ok(Number.isFinite(l.corps.partie.prochainTourLe));
  assert.equal(brevo.emails.length, 2, "e-mail de lancement à chaque inscrit");

  for (const [c, moi] of [[hote, "Hôtesse"], [ami, "Albert"]]) {
    const e = await c.get(`/api/parties/${p.id}/etat`);
    assert.equal(e.statut, 200, JSON.stringify(e.corps));
    assert.equal(e.corps.partie.id, p.id);
    assert.equal(e.corps.moi.pseudo, moi);
    assert.ok(e.corps.moi.personnage?.id, "personnage attribué");
    assert.ok(!JSON.stringify(e.corps).includes('"verite"'));
  }
  assert.equal((await banc.client().get(`/api/parties/${p.id}/etat`)).statut, 401);
  const intrus = await banc.connecter("intrus@exemple.test", { pseudo: "Intrus", ip: "203.0.113.101" });
  assert.equal((await intrus.get(`/api/parties/${p.id}/etat`)).statut, 403);

  // Un joueur supprime son compte : quitter() du vrai moteur, participation conservée, « Joueur parti » partout.
  assert.equal((await ami.del("/api/moi")).statut, 204);
  assert.ok(banc.env.PARTIE.appels.some((a) => a.methode === "quitter"));
  const apres = (await hote.get(`/api/parties/${p.id}`)).corps.inscrits;
  assert.equal(apres.find((i) => i.compteId === ami.compte.id)?.pseudo, "Joueur parti");
  assert.equal(apres.find((i) => i.compteId === hote.compte.id)?.pseudo, "Hôtesse");
  const vue = await hote.get(`/api/parties/${p.id}/etat`);
  assert.equal(vue.statut, 200);
  assert.ok(!JSON.stringify(vue.corps).includes("Albert"), "l'ancien pseudo reste visible");
});

test("inscrits : hôte d'abord, puis ordre d'arrivée, même à la milliseconde près", async () => {
  const { banc, hote } = await banc3();
  const { corps: { partie: p } } = await hote.post("/api/parties", REGLAGES_OK);
  const a = await banc.connecter("a@exemple.test", { pseudo: "Zed", ip: "203.0.113.110" });
  const b = await banc.connecter("b@exemple.test", { pseudo: "Abel", ip: "203.0.113.111" });
  await b.post(`/api/parties/${p.id}/rejoindre`);
  await a.post(`/api/parties/${p.id}/rejoindre`);
  banc.env.DB.sqlite.prepare("UPDATE participations SET rejoint_le = 1").run();
  assert.deepEqual((await hote.get(`/api/parties/${p.id}`)).corps.inscrits.map((i) => i.pseudo), ["Hôtesse", "Abel", "Zed"]);
});
