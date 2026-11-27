// Lot A : connexion par code, session, compte, limites anti-abus, EMAIL_MODE, administration des hôtes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { creerBanc, fauxBrevo } from "./outils/api.mjs";
import { sha256 } from "../worker/src/session.js";

test("connexion : code par e-mail, session, compte créé à la première vérification", async () => {
  const banc = creerBanc(), brevo = fauxBrevo();
  try {
    const c = banc.client();
    assert.equal((await c.post("/api/auth/code", { email: "  Julie@Exemple.TEST " })).statut, 204);
    assert.equal(brevo.emails.length, 1);
    const mail = brevo.emails[0];
    assert.equal(mail.to[0].email, "julie@exemple.test");
    assert.equal(mail.entetes["api-key"], "cle-de-test");
    assert.deepEqual(mail.sender, { email: "jeu@exemple.test", name: "Test" });
    assert.ok(mail.textContent && mail.htmlContent);
    const code = brevo.dernierCode("julie@exemple.test");
    assert.match(code, /^\d{6}$/);
    assert.ok(mail.textContent.includes(code) && mail.htmlContent.includes(code));
    const brut = banc.env.DB.sqlite.prepare("SELECT code_hash FROM codes").get();
    assert.notEqual(brut.code_hash, code, "code stocké en clair");
    assert.equal(banc.env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM comptes").get().n, 0, "compte créé avant vérification");

    assert.equal((await c.get("/api/moi")).statut, 401);
    const v = await c.post("/api/auth/verifier", { email: "JULIE@exemple.test", code });
    assert.equal(v.statut, 200);
    assert.deepEqual(Object.keys(v.corps.compte).sort(), ["email", "id", "pseudo", "reglages", "role"]);
    assert.equal(v.corps.compte.role, "joueur");
    assert.equal(v.corps.compte.pseudo, null);
    const sc = v.entetes.get("set-cookie");
    assert.match(sc, /^evj_session=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=7776000$/);
    const jeton = c.cookie.split("=")[1];
    const s = banc.env.DB.sqlite.prepare("SELECT jeton_hash FROM sessions").get();
    assert.equal(s.jeton_hash, await sha256(jeton), "seul le SHA-256 du jeton est en base");

    assert.equal((await c.get("/api/moi")).corps.compte.email, "julie@exemple.test");
    // Code à usage unique.
    assert.equal((await banc.client().post("/api/auth/verifier", { email: "julie@exemple.test", code })).corps.erreur.code, "code_invalide");

    // Deuxième appareil : même compte, deux sessions ; déconnexion de l'un seulement.
    await c.post("/api/auth/code", { email: "julie@exemple.test" });
    const tel = banc.client();
    const v2 = await tel.post("/api/auth/verifier", { email: "julie@exemple.test", code: brevo.dernierCode("julie@exemple.test") });
    assert.equal(v2.corps.compte.id, v.corps.compte.id);
    assert.equal(banc.env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 2);
    const d = await tel.post("/api/auth/deconnexion");
    assert.equal(d.statut, 204);
    assert.match(d.entetes.get("set-cookie"), /Max-Age=0/);
    assert.equal((await tel.get("/api/moi")).statut, 401);
    assert.equal((await c.get("/api/moi")).statut, 200);
  } finally { brevo.restaurer(); }
});

test("session : cookie inconnu, mal formé ou expiré ; vu_le mis à jour au plus une fois par jour", async () => {
  const banc = creerBanc();
  const c = await banc.connecter("marc@exemple.test");
  const db = banc.env.DB.sqlite;
  const autre = banc.client();
  autre.cookie = "evj_session=pas-un-jeton";
  assert.equal((await autre.get("/api/moi")).statut, 401);
  autre.cookie = `evj_session=${"A".repeat(43)}`;
  assert.equal((await autre.get("/api/moi")).statut, 401);

  db.prepare("UPDATE comptes SET vu_le = 1000").run();
  await c.get("/api/moi");
  const vu = db.prepare("SELECT vu_le FROM comptes").get().vu_le;
  assert.ok(vu > 1000);
  db.prepare("UPDATE comptes SET vu_le = ?").run(vu - 1000);
  await c.get("/api/moi");
  assert.equal(db.prepare("SELECT vu_le FROM comptes").get().vu_le, vu - 1000, "vu_le réécrit dans la journée");

  db.prepare("UPDATE sessions SET expire_le = 1").run();
  assert.equal((await c.get("/api/moi")).statut, 401);
});

test("code : 5 essais au plus, expiration, format", async () => {
  const banc = creerBanc(), brevo = fauxBrevo();
  try {
    const c = banc.client(), email = "lea@exemple.test";
    await c.post("/api/auth/code", { email });
    const bon = brevo.dernierCode(email), faux = bon === "000000" ? "111111" : "000000";
    assert.equal((await c.post("/api/auth/verifier", { email, code: "12a" })).corps.erreur.code, "code_invalide");
    for (let i = 0; i < 4; i++) assert.equal((await c.post("/api/auth/verifier", { email, code: faux })).corps.erreur.code, "code_invalide");
    const cinquieme = await c.post("/api/auth/verifier", { email, code: faux });
    assert.equal(cinquieme.statut, 400);
    assert.equal((await c.post("/api/auth/verifier", { email, code: bon })).statut, 400, "le bon code passe après 5 essais");

    await c.post("/api/auth/code", { email });
    banc.env.DB.sqlite.prepare("UPDATE codes SET expire_le = 1").run();
    const exp = await c.post("/api/auth/verifier", { email, code: brevo.dernierCode(email) });
    assert.equal(exp.corps.erreur.code, "code_expire");
    assert.equal((await c.post("/api/auth/code", { email: "pas-une-adresse" })).statut, 400);
  } finally { brevo.restaurer(); }
});

test("anti-abus : 3 envois par heure et par adresse, 20 par IP, même réponse que l'adresse existe ou non", async () => {
  const banc = creerBanc(), brevo = fauxBrevo();
  try {
    await banc.connecter("existe@exemple.test", { ip: "198.51.100.9" });
    const c = banc.client("198.51.100.1");
    const reponses = [];
    for (const email of ["existe@exemple.test", "inconnu@exemple.test"]) {
      reponses.push((await c.post("/api/auth/code", { email })).statut);
    }
    assert.deepEqual(reponses, [204, 204]);
    for (let i = 0; i < 2; i++) assert.equal((await c.post("/api/auth/code", { email: "inconnu@exemple.test" })).statut, 204);
    const trop = await c.post("/api/auth/code", { email: "INCONNU@exemple.test" });
    assert.equal(trop.statut, 429);
    assert.equal(trop.corps.erreur.code, "trop_de_demandes");
    // Une heure plus tard, c'est reparti.
    banc.env.DB.sqlite.prepare("UPDATE envois_codes SET envoye_le = envoye_le - 3600001").run();
    assert.equal((await c.post("/api/auth/code", { email: "inconnu@exemple.test" })).statut, 204);

    const ip = banc.client("192.0.2.50");
    for (let i = 0; i < 20; i++) assert.equal((await ip.post("/api/auth/code", { email: `n${i}@exemple.test` })).statut, 204);
    assert.equal((await ip.post("/api/auth/code", { email: "n20@exemple.test" })).statut, 429);
    assert.equal((await banc.client("192.0.2.51").post("/api/auth/code", { email: "n20@exemple.test" })).statut, 204);
    const cles = banc.env.DB.sqlite.prepare("SELECT DISTINCT cle FROM limites").all().map((l) => l.cle);
    assert.ok(cles.every((k) => /^[0-9a-f]{64}$/.test(k)), "adresse IP stockée en clair");
  } finally { brevo.restaurer(); }
});

test("EMAIL_MODE : test = admins seulement, sans erreur pour les autres ; sans clé Brevo = erreur claire", async () => {
  const banc = creerBanc({ EMAIL_MODE: "test" }), brevo = fauxBrevo();
  const journal = console.log;
  console.log = () => {};
  try {
    banc.env.DB.sqlite.prepare("INSERT INTO comptes (id, email, role, cree_le) VALUES ('c_admin', 'chef@exemple.test', 'admin', 0)").run();
    assert.equal((await banc.client().post("/api/auth/code", { email: "ami@exemple.test" })).statut, 204);
    assert.equal(brevo.emails.length, 0, "e-mail envoyé à un non-admin en mode test");
    assert.equal((await banc.client().post("/api/auth/code", { email: "Chef@exemple.test" })).statut, 204);
    assert.equal(brevo.emails.length, 1);
    banc.env.EMAIL_MODE = undefined;
    await banc.client().post("/api/auth/code", { email: "ami2@exemple.test" });
    assert.equal(brevo.emails.length, 1, "mode absent = mode test");

    const sansCle = creerBanc({ BREVO_API_KEY: undefined });
    const err = console.error;
    console.error = () => {};
    try {
      const r = await sansCle.client().post("/api/auth/code", { email: "x@exemple.test" });
      assert.equal(r.statut, 500);
      assert.match(r.corps.erreur.message, /configuré/);
    } finally { console.error = err; }
  } finally { brevo.restaurer(); console.log = journal; }
});

test("compte : pseudo, réglages, suppression", async () => {
  const banc = creerBanc();
  const c = await banc.connecter("zoe@exemple.test");
  assert.equal((await c.patch("/api/moi", { pseudo: "" })).statut, 400);
  assert.equal((await c.patch("/api/moi", { pseudo: "x".repeat(25) })).statut, 400);
  assert.equal((await c.patch("/api/moi", { pseudo: "Joueur parti" })).statut, 400);
  assert.equal((await c.patch("/api/moi", { pseudo: "a\u0000b" })).statut, 400);
  const r = await c.patch("/api/moi", { pseudo: "  Zoé   la  Fine ", reglages: { son: false } });
  assert.equal(r.corps.compte.pseudo, "Zoé la Fine");
  assert.deepEqual(r.corps.compte.reglages, { son: false });
  assert.equal((await c.patch("/api/moi", { reglages: [1] })).statut, 400);
  assert.equal((await c.patch("/api/moi", { role: "admin" })).corps.compte.role, "joueur", "le rôle ne se change pas soi-même");

  const d = await c.del("/api/moi");
  assert.equal(d.statut, 204);
  assert.equal((await c.get("/api/moi")).statut, 401);
  assert.equal(banc.env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM comptes").get().n, 0);
  assert.equal(banc.env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0);
});

test("droits : joueur, hôte, admin ; gestion des hôtes", async () => {
  const banc = creerBanc();
  const joueur = await banc.connecter("j@exemple.test");
  const hote = await banc.connecter("h@exemple.test", { role: "hote" });
  const admin = await banc.connecter("a@exemple.test", { role: "admin" });
  assert.equal((await banc.client().get("/api/scenarios")).statut, 401);
  assert.equal((await joueur.get("/api/scenarios")).statut, 403);
  assert.equal((await hote.get("/api/scenarios")).statut, 200);
  assert.equal((await hote.get("/api/admin/hotes")).statut, 403);
  assert.equal((await joueur.post("/api/parties", {})).statut, 403);

  const liste = await admin.get("/api/admin/hotes");
  assert.deepEqual(liste.corps.hotes.map((h) => h.email).sort(), ["a@exemple.test", "h@exemple.test"]);
  // Désigner par e-mail : compte existant promu, compte absent créé.
  assert.equal((await admin.post("/api/admin/hotes", { email: "J@exemple.test" })).corps.hote.role, "hote");
  assert.equal((await joueur.get("/api/scenarios")).statut, 200);
  const nouveau = await admin.post("/api/admin/hotes", { email: "nouvel.ami@exemple.test" });
  assert.equal(nouveau.corps.hote.role, "hote");
  assert.equal((await admin.post("/api/admin/hotes", { email: "a@exemple.test" })).corps.hote.role, "admin", "un admin reste admin");
  assert.equal((await admin.del(`/api/admin/hotes/${joueur.compte.id}`)).statut, 204);
  assert.equal((await joueur.get("/api/scenarios")).statut, 403);
  assert.equal((await admin.del(`/api/admin/hotes/${admin.compte.id}`)).statut, 403);
  assert.equal((await admin.del("/api/admin/hotes/c_inconnu")).statut, 404);
});
