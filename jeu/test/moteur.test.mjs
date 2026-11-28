// Moteur de jeu (lot B) : parties simulées de bout en bout avec scenarios/exemple.json et l'IA simulée.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  creerEtat, agir, avancerTour, vueJoueur, contextePersonnage, contexteRecit, prochaineHeure, tourReel, ErreurJeu, reveler,
} from "../worker/src/moteur/index.js";
import { Deroulement } from "../worker/src/moteur/deroulement.js";
import { iaSimulee } from "../worker/src/ia/index.js";
import { routes } from "../worker/src/jeu.js";
import { exempleUnCrime, exemple as exempleComplet } from "./outils/scenarios.mjs";

const JEU = join(dirname(fileURLToPath(import.meta.url)), "..");
// Format à un crime (verite d'avant les crimes multiples) ; le scénario à deux crimes : `deuxCrimes`.
const exemple = exempleUnCrime, deuxCrimes = exempleComplet;
const MIN = 60_000;
const T0 = Date.UTC(2026, 10, 27, 9, 0); // vendredi 27 novembre 2026, 10 h à Paris

/** Faux D1 minimal sur node:sqlite (migrations du jeu), API prepare().bind().first/all/run. */
function fauxD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(JEU, "worker/migrations/0001_socle.sql"), "utf8"));
  return {
    sqlite: db,
    prepare(sql) {
      let args = [];
      const st = {
        bind: (...a) => ((args = a), st),
        first: async () => db.prepare(sql).get(...args) ?? null,
        all: async () => ({ results: db.prepare(sql).all(...args) }),
        run: async () => (db.prepare(sql).run(...args), { success: true }),
      };
      return st;
    },
  };
}
function stockMemoire() {
  const m = new Map();
  return { lire: (c) => (m.has(c) ? structuredClone(m.get(c)) : null), ecrire: (c, v) => m.set(c, structuredClone(v)) };
}
function preparerD1(db, id, comptes, etat = "en_cours") {
  for (const c of comptes) db.sqlite.prepare("INSERT INTO comptes (id, email, pseudo, cree_le) VALUES (?, ?, ?, 0)").run(c, `${c}@exemple.fr`, c);
  db.sqlite.prepare("INSERT INTO scenarios (id, titre, fiche, contenu, maj_le) VALUES ('exemple', 'x', '{}', '{}', 0)").run();
  db.sqlite.prepare("INSERT INTO parties (id, hote_id, scenario_id, etat, reglages, titre, cree_le) VALUES (?, ?, 'exemple', ?, '{}', 'x', 0)").run(id, comptes[0], etat);
  for (const c of comptes) db.sqlite.prepare("INSERT INTO participations (partie_id, compte_id, rejoint_le) VALUES (?, ?, 0)").run(id, c);
}
function partieSimulee({ duree = "soiree", joueurs = [{ compteId: "c_a", pseudo: "Julie" }, { compteId: "c_b", pseudo: "Marc" }], scenario = exemple(), apresTour } = {}) {
  const horloge = { t: T0 };
  const db = fauxD1();
  preparerD1(db, "K7RX", joueurs.map((j) => j.compteId));
  const d = new Deroulement({ stock: stockMemoire(), ia: iaSimulee(), db, horloge: () => horloge.t, apresTour });
  return { d, db, horloge, scenario, joueurs, reglages: { mode: "suspects", duree, ton: "humour", difficulte: "normale" } };
}
const ok = (r) => { assert.ok(!r?.erreur, JSON.stringify(r?.erreur)); return r; };

/** Aucune clé ni texte de vérité, aucun secret d'un autre personnage, aucun indice non détenu. */
function sansVerite(objet, scenario, etat, compteId, quoi) {
  const json = JSON.stringify(objet);
  for (const cle of ["verite", "chronologie", "cache", "vrai", "prouve", "accuse", "disculpe", "emploiDuTemps", "secours", "caractere", "garde", "mobile", "modeOperatoire", "temoins", "mensonge", "cedeSi", "aveu"]) {
    assert.ok(!json.includes(`"${cle}":`), `clé « ${cle} » (${quoi}, ${compteId})`);
  }
  const v = scenario.verite;
  for (const t of [v.mobile, v.modeOperatoire, ...v.chronologie.map((f) => f.fait)]) assert.ok(!json.includes(t), `vérité (${quoi}) : ${t}`);
  const moi = etat.joueurs[compteId];
  for (const p of scenario.personnages) {
    if (p.id === moi.personnage) continue;
    for (const s of p.cache || []) for (const t of [s.texte, s.mensonge, s.aveu]) assert.ok(!t || !json.includes(t), `secret de ${p.id} (${quoi})`);
    for (const s of p.sait) assert.ok(!json.includes(s), `ce que sait ${p.id} (${quoi})`);
  }
  for (const i of scenario.indices) if (!moi.indices.some((x) => x.id === i.id)) assert.ok(!json.includes(i.texte), `indice ${i.id} non détenu (${quoi})`);
}

/** Clés et textes que seule la vérité (ou la fiche d'un autre) contient : aucun ne doit apparaître dans une vue. */
function verifierVue(vue, scenario, compteId, etat) {
  sansVerite(vue, scenario, etat, compteId, "vue");
  const json = JSON.stringify(vue);
  for (const cle of ["verite", "chronologie", "cache", "vrai", "prouve", "accuse", "disculpe", "emploiDuTemps", "secours", "caractere", "garde", "mobile", "modeOperatoire", "temoins", "mensonge", "cedeSi", "aveu"]) {
    assert.ok(!json.includes(`"${cle}":`), `clé « ${cle} » dans la vue de ${compteId}`);
  }
  const v = scenario.verite;
  for (const t of [v.mobile, v.modeOperatoire, ...v.chronologie.map((f) => f.fait)]) assert.ok(!json.includes(t), `vérité dans la vue : ${t}`);
  const moi = etat.joueurs[compteId];
  for (const p of scenario.personnages) {
    if (p.id === moi.personnage) continue;
    for (const s of p.cache || []) for (const t of [s.texte, s.mensonge, s.aveu]) assert.ok(!t || !json.includes(t), `secret de ${p.id} dans la vue de ${compteId}`);
    assert.ok(!p.objectifSecret || !json.includes(p.objectifSecret), `objectif de ${p.id} visible`);
    for (const s of p.sait) assert.ok(!json.includes(s), `ce que sait ${p.id} visible`);
  }
  for (const i of scenario.indices) if (!moi.indices.some((x) => x.id === i.id)) assert.ok(!json.includes(i.texte), `indice ${i.id} non trouvé visible`);
  for (const pr of vue.presents) if (!pr.joueur && pr.lieu === vue.moi.lieu) assert.equal(etat.pnj[pr.id].lieu, vue.moi.lieu);
  for (const [pid, p] of Object.entries(etat.pnj)) {
    if (p.lieu === moi.lieu) assert.ok(vue.presents.some((x) => x.id === pid), `${pid} présent mais invisible`);
    else assert.ok(!vue.presents.some((x) => x.id === pid && x.lieu === moi.lieu), `${pid} affiché à tort`);
  }
}

test("tours base 5 et heure du récit à Paris", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((t) => tourReel(t, 3)), [1, 2, 2, 3, 3]);
  assert.deepEqual([0, 1, 5].map((t) => tourReel(t, 5)), [0, 1, 5]);
  assert.equal(new Date(prochaineHeure(T0, "20:00", "Europe/Paris")).toISOString(), "2026-11-27T19:00:00.000Z");
  const ete = Date.UTC(2026, 6, 1, 19, 30); // 21 h 30 à Paris en été
  assert.equal(new Date(prochaineHeure(ete, "20:00", "Europe/Paris")).toISOString(), "2026-07-02T18:00:00.000Z");
});

test("attribution : le coupable va à un joueur, l'attribution de l'hôte est respectée, même graine = même partie", () => {
  const s = exemple();
  const j = [{ compteId: "a", pseudo: "A" }, { compteId: "b", pseudo: "B" }];
  for (let g = 0; g < 20; g++) {
    const e = creerEtat(s, { mode: "suspects", duree: "soiree" }, j, g, { maintenant: T0 });
    const roles = Object.values(e.joueurs).map((x) => x.personnage).sort();
    assert.equal(roles[0], "lea");
    assert.ok(["tom", "zoe"].includes(roles[1]));
    assert.deepEqual(Object.keys(e.pnj).sort(), ["boulanger", "mamie", ["tom", "zoe"].find((x) => x !== roles[1])].sort());
    assert.equal(e.nbTours, 5);
  }
  const imposee = creerEtat(s, { mode: "suspects", duree: "3j" }, [{ ...j[0], personnage: "tom" }, j[1]], 1, { maintenant: T0 });
  assert.equal(imposee.joueurs.a.personnage, "tom");
  assert.equal(imposee.joueurs.b.personnage, "lea");
  assert.equal(imposee.nbTours, 3);
  assert.deepEqual(creerEtat(s, {}, j, "x", { maintenant: T0 }), creerEtat(s, {}, j, "x", { maintenant: T0 }));
  assert.throws(() => creerEtat(s, {}, [...j, { compteId: "c" }, { compteId: "d" }], 1), ErreurJeu);
});

test("partie Soirée à 2 joueurs, de bout en bout jusqu'à la révélation", async () => {
  const recus = [];
  const p = partieSimulee({ apresTour: async (partie, recits) => recus.push({ partie, recits }) });
  const { d, horloge, scenario } = p;
  const init = ok(await d.initialiser({ partie: { id: "K7RX", titre: "Le gâteau disparu" }, scenario, joueurs: p.joueurs, reglages: p.reglages, maintenant: T0, graine: 7 }));
  assert.equal(init.prochainTourLe, T0 + 20 * MIN);
  const etat0 = d.exporter().etat;
  const coupable = etat0.ordre.find((c) => etat0.joueurs[c].personnage === "lea");
  const enqueteur = etat0.ordre.find((c) => c !== coupable);

  let v = ok(await d.vue(enqueteur));
  assert.equal(v.partie.tour, 1);
  assert.equal(v.partie.phase, "jeu");
  assert.equal(v.moi.lieu, "entree");
  assert.equal(v.moi.actionsRestantes, 3);
  assert.equal(v.moi.personnage.role, "suspect");
  assert.equal(ok(await d.vue(coupable)).moi.personnage.role, "coupable");
  assert.equal(v.journal.dernierTour, 0);
  assert.ok(!v.presents.some((x) => x.id === "mamie"), "Mamie (cuisine) invisible depuis l'entrée");
  assert.equal(v.plan.lieux.find((l) => l.id === "cuisine").elements.length, 0, "pièce inexplorée sans éléments");

  // Tour 1 : fouille vide, déplacement, fouille, interrogatoire.
  let r = ok(await d.agir(enqueteur, { route: "actions", type: "fouiller", element: "entree-paillasson" }));
  assert.equal(r.resultat.texte, "Un paillasson usé.");
  r = ok(await d.agir(enqueteur, { route: "actions", type: "deplacer", lieu: "cuisine" }));
  assert.ok(r.vue.presents.some((x) => x.id === "mamie" && x.lieu === "cuisine"));
  r = ok(await d.agir(enqueteur, { route: "actions", type: "fouiller", element: "cuisine-table" }));
  assert.deepEqual(r.resultat.indices.map((i) => i.id), ["assiette-vide"]);
  assert.equal((await d.agir(enqueteur, { route: "actions", type: "interroger", personnage: "mamie" })).erreur.code, "plus_d_actions");
  assert.equal((await d.agir(enqueteur, { route: "questions", personnage: "mamie", texte: "Vous avez vu ?" })).erreur.code, "action_impossible");
  assert.equal((await d.agir(enqueteur, { route: "revelation" })).erreur.code, "interdit");
  assert.equal((await d.agir(enqueteur, { route: "vote", coupable: "lea", justification: "x" })).erreur.code, "action_impossible");

  // Messages privés (gratuits) et indice montré.
  const m = ok(await d.agir(enqueteur, { route: "messages", a: coupable, texte: "Tu étais où à 15 h ?" }));
  assert.equal(m.message.de, enqueteur);
  assert.equal(ok(await d.vue(coupable)).messagesNonLus, 1);
  const lus = ok(await d.agir(coupable, { route: "lire_messages", avec: enqueteur }));
  assert.equal(lus.messages.length, 1);
  assert.equal(ok(await d.vue(coupable)).messagesNonLus, 0);
  const soi = ok(await d.agir(coupable, { route: "lire_messages", avec: coupable }));
  assert.equal(soi.messages.length, 0, "pas de fil avec soi-même");
  ok(await d.agir(enqueteur, { route: "montrer", indice: "assiette-vide", a: coupable }));
  assert.ok(ok(await d.vue(coupable)).indices.some((i) => i.id === "assiette-vide" && i.de === enqueteur && i.origine === "montre"));
  assert.ok(ok(await d.vue(enqueteur)).indices.some((i) => i.id === "assiette-vide"), "montrer : on le garde");

  // Le tour avance quand un joueur ouvre la vue après l'échéance.
  horloge.t = T0 + 20 * MIN + 1000;
  v = ok(await d.vue(enqueteur));
  assert.equal(v.partie.tour, 2);
  assert.equal(v.moi.actionsRestantes, 3);
  assert.equal(v.journal.dernierTour, 1);
  assert.ok(v.journal.nonLu);
  assert.equal(recus.length, 1);
  assert.equal(recus[0].recits.length, 2);
  assert.ok(recus[0].recits.find((x) => x.compteId === enqueteur).texte.includes("Assiette vide"));

  // Tour 2 : interrogatoire de Mamie (toujours en cuisine), questions, puis le jardin par l'entrée.
  r = ok(await d.agir(enqueteur, { route: "actions", type: "interroger", personnage: "mamie" }));
  assert.equal(r.resultat.questionsRestantes, 3);
  let q = ok(await d.agir(enqueteur, { route: "questions", personnage: "mamie", texte: "Qui a pris le gâteau ?" }));
  assert.equal(q.questionsRestantes, 2);
  assert.equal(q.reponse.texte, "Mon pauvre gâteau…");
  q = ok(await d.agir(enqueteur, { route: "questions", personnage: "mamie", indice: "assiette-vide" }));
  assert.equal(q.vue.moi.interrogatoire.questionsRestantes, 1);
  r = ok(await d.agir(enqueteur, { route: "actions", type: "deplacer", lieu: "jardin" }));
  assert.equal(r.vue.moi.interrogatoire, null, "un déplacement clôt l'interrogatoire");
  r = ok(await d.agir(enqueteur, { route: "actions", type: "fouiller", element: "jardin-banc" }));
  assert.deepEqual(r.resultat.indices.map((i) => i.id), ["miettes-banc"]);

  // Tours 3 et 4 sans action, puis le dernier tour : vote.
  for (const t of [2, 3, 4]) {
    horloge.t = T0 + t * 20 * MIN + 1000;
    assert.ok(ok(await d.avancer(horloge.t)) > horloge.t);
  }
  v = ok(await d.vue(coupable));
  assert.equal(v.partie.tour, 5);
  assert.equal(v.partie.phase, "vote");
  assert.equal(v.vote.ouvert, true);
  assert.equal(v.partie.voteLimite, T0 + 100 * MIN);
  ok(await d.agir(coupable, { route: "vote", coupable: "mamie", justification: "Elle a fait le gâteau." }));
  ok(await d.agir(coupable, { route: "vote", coupable: "tom", justification: "Il était dans l'entrée." }));
  assert.equal(ok(await d.vue(coupable)).vote.monVote.coupable, "tom", "vote modifiable");
  ok(await d.agir(enqueteur, { route: "vote", coupable: "lea", justification: "Les miettes sur le banc du jardin." }));

  // Tous ont voté : révélation immédiate.
  v = ok(await d.vue(enqueteur));
  assert.equal(v.partie.phase, "revelation");
  assert.equal(v.partie.etat, "finie");
  const rev = ok(await d.agir(coupable, { route: "revelation" }));
  assert.equal(rev.coupable.id, "lea");
  assert.equal(rev.coupable.compteId, coupable);
  assert.equal(rev.votes.length, 2);
  assert.ok(rev.votes.find((x) => x.compteId === enqueteur).juste);
  assert.equal(rev.chronologie.length, 2);
  assert.deepEqual(rev.recaps.find((x) => x.compteId === enqueteur).echanges, [coupable]);
  assert.ok(!JSON.stringify(rev.recaps).includes("Tu étais où"), "jamais le contenu des messages");
  assert.deepEqual(rev.titres.map((t) => t.id), ["fin-limier", "meilleur-menteur", "fausse-piste"].filter((id) => id === "fin-limier"));
  assert.equal(rev.scores.find((s) => s.compteId === enqueteur).detail.bonCoupable, 3);
  assert.equal(rev.scores.find((s) => s.compteId === coupable).detail.trompes, 0);
  assert.equal(p.db.sqlite.prepare("SELECT etat FROM parties WHERE id = 'K7RX'").get().etat, "finie");
  assert.equal((await d.agir(enqueteur, { route: "actions", type: "deplacer", lieu: "entree" })).erreur.code, "action_impossible");
  const journal = ok(await d.journal(enqueteur));
  assert.deepEqual(journal.tours.map((x) => x.tour), [0, 1, 2, 3, 4]);
  assert.ok(journal.tours.every((x) => x.recit));
  assert.ok(journal.tours[0].evenements[0].includes("gâteau de Mamie a disparu"));
  assert.ok(!ok(await d.vue(enqueteur)).journal.nonLu);
});

test("partie de 3 jours : avance seule à 20 h sans aucune action, jusqu'à la révélation", async () => {
  const p = partieSimulee({ duree: "3j" });
  const { d } = p;
  const { prochainTourLe } = ok(await d.initialiser({ partie: { id: "K7RX", titre: "x" }, scenario: p.scenario, joueurs: p.joueurs, reglages: p.reglages, maintenant: T0, graine: 3 }));
  assert.equal(new Date(prochainTourLe).toISOString(), "2026-11-27T19:00:00.000Z");
  let ech = prochainTourLe;
  const echeances = [];
  for (let i = 0; i < 5 && ech; i++) {
    ech = await d.avancer(ech + 3 * MIN); // la tâche planifiée passe quelques minutes après l'échéance
    echeances.push(ech);
  }
  assert.deepEqual(echeances.slice(0, 2).map((x) => new Date(x).toISOString()), ["2026-11-28T19:00:00.000Z", "2026-11-29T19:00:00.000Z"]);
  assert.equal(echeances[2], null);
  const e = d.exporter().etat;
  assert.equal(e.phase, "revelation");
  assert.equal(e.revelation.votes.length, 0);
  assert.equal(p.db.sqlite.prepare("SELECT etat FROM parties WHERE id = 'K7RX'").get().etat, "finie");
  // Lancée à 19 h : le premier tour dure jusqu'au lendemain 20 h.
  const tard = creerEtat(p.scenario, { duree: "3j" }, p.joueurs, 1, { maintenant: Date.UTC(2026, 10, 27, 18, 0) });
  assert.equal(new Date(tard.prochainTourLe).toISOString(), "2026-11-28T19:00:00.000Z");
});

test("rythme par l'hôte : aucune échéance, l'hôte fait avancer chaque tour puis clôt le vote ; route réservée à l'hôte et à l'admin", async () => {
  const p = partieSimulee({ duree: "3j" });
  const { d, horloge } = p;
  p.reglages.rythme = "hote";
  const init = ok(await d.initialiser({ partie: { id: "K7RX", titre: "x", hoteId: "c_a" }, scenario: p.scenario, joueurs: p.joueurs, reglages: p.reglages, maintenant: T0, graine: 2 }));
  assert.equal(init.prochainTourLe, null);
  const va = ok(await d.vue("c_a")), vb = ok(await d.vue("c_b"));
  assert.deepEqual([va.partie.rythme, va.partie.hote, vb.partie.hote, va.partie.prochainTourLe], ["hote", true, false, null]);
  horloge.t = T0 + 30 * 24 * 60 * MIN;
  assert.equal(await d.avancer(horloge.t), null, "la tâche planifiée ne fait rien");
  assert.equal(d.exporter().etat.tour, 1);

  const env = { DB: p.db, PARTIE: { idFromName: (n) => n, get: () => d } };
  const appel = (compte) => routes["POST /api/parties/:id/avancer"]({ env, params: { id: "k7rx" }, compte, corps: {} });
  await assert.rejects(appel({ id: "c_b", role: "joueur" }), (x) => x.code === "interdit");
  assert.deepEqual(await appel({ id: "c_a", role: "joueur" }), { tour: 2, phase: "jeu", etat: "en_cours", prochainTourLe: null });
  assert.equal(d.exporter().etat.journaux.c_b.at(-1).tour, 1);
  assert.ok(d.exporter().etat.journaux.c_b.find((x) => x.tour === 1).recit, "récit du tour écoulé écrit");
  assert.equal((await appel({ id: "c_admin", role: "admin" })).phase, "vote", "l'admin aussi, sans être inscrit");
  ok(await d.agir("c_a", { route: "vote", coupable: "mamie", justification: "Intuition." }));
  assert.equal(d.exporter().etat.phase, "vote", "un vote sur deux : le vote reste ouvert");
  assert.equal((await appel({ id: "c_a", role: "joueur" })).etat, "finie", "au dernier tour : vote clos, révélation");
  assert.equal(d.exporter().etat.phase, "revelation");
  assert.equal(p.db.sqlite.prepare("SELECT etat FROM parties WHERE id = 'K7RX'").get().etat, "finie");
  await assert.rejects(appel({ id: "c_a", role: "joueur" }), (x) => x.code === "action_impossible");
});

test("tour suivant forcé en rythme automatique : nouvelle échéance comptée depuis maintenant", async () => {
  const p = partieSimulee();
  const { d, horloge } = p;
  ok(await d.initialiser({ partie: { id: "K7RX", titre: "x", hoteId: "c_a" }, scenario: p.scenario, joueurs: p.joueurs, reglages: p.reglages, maintenant: T0, graine: 2 }));
  horloge.t = T0 + 5 * MIN;
  const r = ok(await d.forcer(horloge.t));
  assert.deepEqual([r.tour, r.phase, r.prochainTourLe], [2, "jeu", T0 + 25 * MIN]);
  assert.equal(p.db.sqlite.prepare("SELECT prochain_tour_le FROM parties WHERE id = 'K7RX'").get().prochain_tour_le, T0 + 25 * MIN);
});

test("joueur inactif : actions perdues, personnage dans sa pièce ; quitter : « Joueur parti »", async () => {
  const p = partieSimulee();
  const { d, horloge } = p;
  ok(await d.initialiser({ partie: { id: "K7RX", titre: "x" }, scenario: p.scenario, joueurs: p.joueurs, reglages: p.reglages, maintenant: T0, graine: 1 }));
  ok(await d.agir("c_a", { route: "actions", type: "deplacer", lieu: "jardin" }));
  ok(await d.agir("c_b", { route: "actions", type: "deplacer", lieu: "cuisine" }));
  horloge.t = T0 + 21 * MIN;
  ok(await d.agir("c_a", { route: "actions", type: "deplacer", lieu: "entree" })); // fait avancer le tour d'abord
  horloge.t = T0 + 41 * MIN;
  await d.avancer(horloge.t);
  const e = d.exporter().etat;
  assert.equal(e.tour, 3);
  assert.equal(e.joueurs.c_b.lieu, "cuisine");
  assert.equal(e.joueurs.c_b.actions, 3);
  assert.deepEqual(ok(await d.quitter("c_b")), { parti: true });
  assert.deepEqual(ok(await d.quitter("c_b")), { parti: true }, "idempotent");
  const v = ok(await d.vue("c_a"));
  assert.equal(v.presents.find((x) => x.joueur?.compteId === "c_b").joueur.pseudo, "Joueur parti");
  assert.ok(v.presents.some((x) => x.id === e.joueurs.c_b.personnage), "personnage conservé");
  assert.equal(v.vote.inscrits, 1);
  assert.equal((await d.agir("c_a", { route: "messages", a: "c_b", texte: "Hé" })).erreur.code, "action_impossible");
  assert.equal((await d.agir("c_b", { route: "actions", type: "deplacer", lieu: "entree" })).erreur.code, "interdit");
  // Il ne reçoit plus rien et ne compte plus dans « tous ont voté ».
  horloge.t = T0 + 61 * MIN;
  await d.avancer(horloge.t);
  const e2 = d.exporter().etat;
  assert.equal(e2.journaux.c_b.length, 3, "plus de journal après le départ");
  horloge.t = T0 + 81 * MIN;
  await d.avancer(horloge.t);
  assert.equal(d.exporter().etat.phase, "vote");
  ok(await d.agir("c_a", { route: "vote", coupable: "mamie", justification: "Intuition." }));
  assert.equal(d.exporter().etat.phase, "revelation", "seul joueur restant : révélation dès son vote");
});

test("graine imprévisible, initialiser idempotent", async () => {
  const p = partieSimulee();
  const init = { partie: { id: "K7RX", titre: "x" }, scenario: p.scenario, joueurs: p.joueurs, reglages: p.reglages, maintenant: T0 };
  const premiere = ok(await p.d.initialiser(init));
  const alea = p.d.exporter().etat.alea;
  assert.deepEqual(ok(await p.d.initialiser({ ...init, maintenant: T0 + 5 * MIN })), premiere);
  assert.equal(p.d.exporter().etat.alea, alea, "l'état n'est pas recréé");
  const graines = new Set();
  for (let i = 0; i < 5; i++) {
    const q = partieSimulee();
    ok(await q.d.initialiser(init)); // même partie, même heure
    graines.add(q.d.exporter().etat.alea);
  }
  assert.ok(graines.size > 1, "graine tirée au hasard, pas dérivée du code et de l'heure");
});

test("clôture : la révélation s'écrit dans l'alarme, plus aucune action ni vote entre-temps", async () => {
  const alarmes = [];
  const p = partieSimulee();
  const d = new Deroulement({ stock: stockMemoire(), ia: iaSimulee(), db: p.db, horloge: () => p.horloge.t, programmer: async (ms) => alarmes.push(ms) });
  ok(await d.initialiser({ partie: { id: "K7RX", titre: "x" }, scenario: p.scenario, joueurs: p.joueurs, reglages: p.reglages, maintenant: T0 }));
  assert.deepEqual(alarmes, [T0 + 20 * MIN]);
  // Un joueur ouvre la vue après l'échéance : le tour avance tout de suite, les récits partent dans l'alarme.
  p.horloge.t = T0 + 21 * MIN;
  let v = ok(await d.vue("c_a"));
  assert.equal(v.partie.tour, 2);
  assert.equal(d.exporter().etat.recitsEnAttente.length, 1);
  assert.equal(alarmes.at(-1), p.horloge.t);
  ok(await d.alarme());
  assert.equal(d.exporter().etat.recitsEnAttente.length, 0);
  assert.ok(d.exporter().etat.journaux.c_a.find((x) => x.tour === 1).recit);
  assert.equal(alarmes.at(-1), T0 + 40 * MIN, "alarme suivante à l'échéance du tour");
  for (const t of [2, 3, 4]) { p.horloge.t = T0 + t * 20 * MIN + 1; await d.alarme(); }
  ok(await d.agir("c_a", { route: "vote", coupable: "tom", justification: "Il ment." }));
  ok(await d.agir("c_b", { route: "vote", coupable: "lea", justification: "Les miettes." }));
  v = ok(await d.vue("c_a"));
  assert.equal(v.partie.phase, "cloture");
  assert.equal(v.vote.ouvert, false);
  const refus = await d.agir("c_a", { route: "vote", coupable: "lea", justification: "Finalement." });
  assert.equal(refus.erreur.code, "action_impossible");
  assert.match(refus.erreur.message, /La révélation se prépare/);
  assert.equal((await d.agir("c_b", { route: "actions", type: "deplacer", lieu: "cuisine" })).erreur.code, "action_impossible");
  assert.equal((await d.agir("c_b", { route: "revelation" })).erreur.code, "interdit");
  ok(await d.alarme());
  assert.equal(ok(await d.vue("c_a")).partie.phase, "revelation");
  assert.equal(ok(await d.agir("c_b", { route: "revelation" })).votes.find((x) => x.compteId === "c_a").coupable, "tom");
  assert.equal(alarmes.at(-1), null, "plus d'alarme après la révélation");
});

test("verrou : pièce fermée, chemin bloqué, ouverte par l'indice-clé", () => {
  const s = exemple();
  s.lieux.find((l) => l.id === "jardin").verrou = { indice: "assiette-vide", message: "La porte du jardin est fermée." };
  const e = creerEtat(s, { duree: "soiree" }, [{ compteId: "a", pseudo: "A", personnage: "tom" }, { compteId: "b", pseudo: "B" }], 1, { maintenant: T0 });
  assert.throws(() => agir(e, s, "a", { type: "deplacer", lieu: "jardin" }), (x) => x.code === "action_impossible" && x.message === "La porte du jardin est fermée.");
  assert.equal(e.joueurs.a.actions, 3, "refus sans coût");
  assert.equal(vueJoueur(e, s, "a").plan.lieux.find((l) => l.id === "jardin").verrouille, true);
  assert.equal(vueJoueur(e, s, "a").plan.scenario, s.id, "le thème connaît le scénario (illustrations)");
  agir(e, s, "a", { type: "deplacer", lieu: "cuisine" });
  agir(e, s, "a", { type: "fouiller", element: "cuisine-table" });
  const r = agir(e, s, "a", { type: "deplacer", lieu: "jardin" });
  assert.deepEqual(r.resultat.deverrouille, ["jardin"]);
  assert.equal(e.joueurs.a.lieu, "jardin");
  assert.equal(vueJoueur(e, s, "b").plan.lieux.find((l) => l.id === "jardin").verrouille, false, "ouverte pour tous");
  assert.throws(() => agir(e, s, "a", { type: "deplacer", lieu: "entree" }), (x) => x.code === "plus_d_actions");
  assert.throws(() => agir(e, s, "b", { type: "fouiller", element: "jardin-banc" }), (x) => x.code === "action_impossible");
  // Une pièce verrouillée ne se traverse pas : entrée fermée, cuisine → jardin impossible sans la clé.
  const s2 = exemple();
  s2.lieux.find((l) => l.id === "entree").verrou = { indice: "emballage" };
  s2.lieux.find((l) => l.id === "entree").depart = false;
  s2.lieux.find((l) => l.id === "cuisine").depart = true;
  const e2 = creerEtat(s2, { duree: "soiree" }, [{ compteId: "a", pseudo: "A" }], 1, { maintenant: T0 });
  assert.throws(() => agir(e2, s2, "a", { type: "deplacer", lieu: "jardin" }), (x) => x.code === "action_impossible");
});

test("sites : changer de site = 1 action, arrivée par l'entrée ; vue (sites, site courant) ; entrée verrouillée", () => {
  const s = exemple();
  const e = creerEtat(s, { duree: "soiree" }, [{ compteId: "a", pseudo: "A", personnage: "tom" }, { compteId: "b", pseudo: "B" }], 1, { maintenant: T0 });
  let v = vueJoueur(e, s, "a");
  assert.deepEqual(v.plan.sites.map((x) => [x.id, x.nom, x.l, x.h, x.entree]), [["maison", "La maison", 8, 4, "entree"], ["boulangerie", "La boulangerie", 5, 3, "boutique"]]);
  assert.equal(v.moi.site, "maison");
  assert.equal(v.plan.lieux.find((l) => l.id === "fournil").site, "boulangerie");
  // Directement au fournil depuis la maison : par la boutique (entrée), 1 seule action.
  const r = agir(e, s, "a", { type: "deplacer", lieu: "fournil" });
  assert.equal(r.resultat.site, "boulangerie");
  assert.match(r.resultat.texte, /« La boulangerie » : pièce « Fournil »/);
  assert.equal(e.joueurs.a.actions, 2);
  assert.deepEqual(e.joueurs.a.tourCourant.lieux, ["boutique", "fournil"]);
  v = vueJoueur(e, s, "a");
  assert.equal(v.moi.site, "boulangerie");
  assert.ok(!v.presents.some((p) => p.id === "boulanger"), "le boulanger est dans la boutique, pas au fournil");
  agir(e, s, "a", { type: "deplacer", lieu: "boutique" });
  assert.ok(vueJoueur(e, s, "a").presents.some((p) => p.id === "boulanger" && p.lieu === "boutique"), "personnage de l'IA d'un autre site");
  // Retour : dans un même site, pas de champ `site` ; vers la maison, arrivée par l'entrée.
  const retour = agir(e, s, "a", { type: "deplacer", lieu: "jardin" });
  assert.equal(retour.resultat.site, "maison");
  assert.deepEqual(e.joueurs.a.tourCourant.lieux.slice(-2), ["entree", "jardin"]);
  // Entrée verrouillée : le site ne s'ouvre qu'avec la clé.
  const s2 = exemple();
  s2.lieux.find((l) => l.id === "boutique").verrou = { indice: "assiette-vide", message: "La boulangerie est fermée." };
  const e2 = creerEtat(s2, { duree: "soiree" }, [{ compteId: "a", pseudo: "A", personnage: "tom" }, { compteId: "b", pseudo: "B" }], 1, { maintenant: T0 });
  assert.throws(() => agir(e2, s2, "a", { type: "deplacer", lieu: "fournil" }), (x) => x.code === "action_impossible");
  assert.equal(e2.joueurs.a.actions, 3);
  // Sans sites : un site implicite, rien ne change dans la vue.
  const s3 = exemple();
  delete s3.sites;
  s3.lieux = s3.lieux.filter((l) => l.site === "maison");
  for (const l of s3.lieux) delete l.site;
  const v3 = vueJoueur(creerEtat(s3, { duree: "soiree" }, [{ compteId: "a", pseudo: "A" }, { compteId: "b", pseudo: "B" }], 1, { maintenant: T0 }), s3, "a");
  assert.deepEqual(v3.plan.sites, [{ id: "principal", nom: null, description: null, l: 8, h: 4, entree: "entree" }]);
  assert.equal(v3.moi.site, "principal");
});

test("difficulté et apparition : la fausse piste absente en Facile, présente en Normale", () => {
  const s = exemple();
  for (const [diff, attendu] of [["facile", 0], ["normale", 1]]) {
    const e = creerEtat(s, { duree: "soiree", difficulte: diff }, [{ compteId: "a", pseudo: "A" }], 1, { maintenant: T0 });
    agir(e, s, "a", { type: "deplacer", lieu: "cuisine" });
    const r = agir(e, s, "a", { type: "fouiller", element: "cuisine-poubelle" });
    assert.equal(r.resultat.indices.length, attendu, diff);
  }
  const s2 = exemple();
  s2.indices.find((i) => i.id === "miettes-banc").apparition = { tourMin: 3, requiert: ["assiette-vide"] };
  const e = creerEtat(s2, { duree: "soiree" }, [{ compteId: "a", pseudo: "A" }], 1, { maintenant: T0 });
  agir(e, s2, "a", { type: "deplacer", lieu: "jardin" });
  assert.equal(agir(e, s2, "a", { type: "fouiller", element: "jardin-banc" }).resultat.indices.length, 0, "trop tôt");
  avancerTour(e, s2, T0 + 21 * MIN);
  avancerTour(e, s2, T0 + 41 * MIN);
  assert.equal(agir(e, s2, "a", { type: "fouiller", element: "jardin-banc" }).resultat.indices.length, 0, "prérequis manquant");
});

test("visibilité : aucune donnée de vérité dans aucune vue, quel que soit le joueur et le moment", async () => {
  for (const graine of [1, 2, 3, 4]) {
    const p = partieSimulee();
    const { d, horloge } = p;
    ok(await d.initialiser({ partie: { id: "K7RX", titre: "x" }, scenario: p.scenario, joueurs: p.joueurs, reglages: p.reglages, maintenant: T0, graine }));
    const verifierTous = async () => {
      const e = d.exporter().etat;
      if (e.phase === "revelation") return;
      for (const c of e.ordre) {
        verifierVue(ok(await d.vue(c)), p.scenario, c, d.exporter().etat);
        const autre = e.ordre.find((x) => x !== c);
        for (const extra of [await d.journal(c), await d.agir(c, { route: "lire_messages", avec: autre })]) {
          sansVerite(ok(extra), p.scenario, d.exporter().etat, c, "journal / messages");
        }
      }
    };
    await verifierTous();
    const plan = [["deplacer", "cuisine"], ["fouiller", "cuisine-table"], ["fouiller", "cuisine-poubelle"], ["deplacer", "jardin"], ["fouiller", "jardin-banc"]];
    await d.agir("c_b", { route: "messages", a: "c_a", texte: "On se retrouve à la cuisine ?" });
    for (const [type, cible] of plan) {
      const r = await d.agir("c_a", { route: "actions", type, lieu: cible, element: cible });
      if (!r.erreur) sansVerite(r.resultat, p.scenario, d.exporter().etat, "c_a", "résultat d'action");
      await verifierTous();
    }
    for (let t = 1; t < 5; t++) {
      horloge.t = T0 + t * 20 * MIN + 1;
      await d.avancer(horloge.t);
      await d.agir("c_b", { route: "actions", type: "deplacer", lieu: t % 2 ? "cuisine" : "entree" });
      await verifierTous();
    }
  }
});

test("contexte d'un personnage pour l'IA : ce qu'il sait, jamais la solution", () => {
  const s = exemple();
  const e = creerEtat(s, { duree: "soiree" }, [{ compteId: "a", pseudo: "A", personnage: "tom" }, { compteId: "b", pseudo: "B" }], 1, { maintenant: T0 });
  agir(e, s, "a", { type: "deplacer", lieu: "cuisine" });
  agir(e, s, "a", { type: "fouiller", element: "cuisine-table" });
  const ctx = contextePersonnage(e, s, "mamie", "a", { indice: "assiette-vide" });
  const json = JSON.stringify(ctx);
  assert.equal(ctx.personnage.nom, "Mamie");
  assert.deepEqual(ctx.temoin.map((f) => f.heure), ["15:00"], "seulement les faits dont elle est témoin");
  assert.equal(ctx.indiceMontre.id, "assiette-vide");
  for (const t of [s.verite.mobile, s.verite.modeOperatoire, "Léa sort au jardin", "Elle a mangé le gâteau.", "Elle était au jardin", "Ne pas être démasquée", "Il a entendu"]) {
    assert.ok(!json.includes(t), `fuite : ${t}`);
  }
  for (const cle of ["verite", "coupable", "chronologie", "indices", "garde", "emploiDuTemps"]) assert.ok(!json.includes(`"${cle}":`), cle);
  // Léa (personnage de l'IA si personne ne la joue) connaît son propre secret, pas plus.
  const e2 = creerEtat(s, { mode: "equipe", duree: "soiree" }, [{ compteId: "a", pseudo: "A", personnage: "tom" }], 1, { maintenant: T0 });
  const lea = JSON.stringify(contextePersonnage(e2, s, "lea", "a"));
  assert.ok(lea.includes("Elle a mangé le gâteau."));
  assert.ok(!lea.includes(s.verite.mobile) && !lea.includes(s.verite.modeOperatoire));
  // Récit : ce que le joueur a fait, rien d'un autre joueur.
  const rec = JSON.stringify(contexteRecit(e, s, "b"));
  assert.ok(!rec.includes("Assiette vide") && !rec.includes(s.verite.modeOperatoire));
});

test("routes de jeu : participation vérifiée dans D1, erreurs du contrat", async () => {
  const p = partieSimulee();
  ok(await p.d.initialiser({ partie: { id: "K7RX", titre: "x" }, scenario: p.scenario, joueurs: p.joueurs, reglages: p.reglages, maintenant: T0, graine: 1 }));
  const env = { DB: p.db, PARTIE: { idFromName: (n) => n, get: () => p.d } };
  const appel = (cle, compte, extra = {}) => routes[cle]({ env, params: { id: "K7RX", ...extra.params }, compte: { id: compte }, corps: extra.corps || {}, url: new URL("https://jeu.evarysth.fr/api/x") });
  const vue = await appel("GET /api/parties/:id/etat", "c_a");
  assert.equal(vue.moi.compteId, "c_a");
  await assert.rejects(appel("GET /api/parties/:id/etat", "intrus"), (x) => x.code === "interdit");
  p.db.sqlite.prepare("UPDATE participations SET exclu = 1 WHERE compte_id = 'c_b'").run();
  await assert.rejects(appel("GET /api/parties/:id/etat", "c_b"), (x) => x.code === "interdit");
  const r = await appel("POST /api/parties/:id/actions", "c_a", { corps: { type: "deplacer", lieu: "cuisine" } });
  assert.equal(r.vue.moi.lieu, "cuisine");
  await assert.rejects(appel("POST /api/parties/:id/actions", "c_a", { corps: { type: "voler" } }), (x) => x.code === "requete_invalide" && x.statut === 400);
  await assert.rejects(appel("GET /api/parties/:id/revelation", "c_a"), (x) => x.code === "interdit");
  await assert.rejects(appel("POST /api/parties/:id/indices/:indice/donner", "c_a", { params: { indice: "rien" }, corps: { a: "c_b" } }), (x) => x.code === "action_impossible" || x.code === "introuvable");
});

/** Variante à identités réelles de l'exemple : noms des rôles jouables remplacés par des repères, un accord. */
function exempleIdentites() {
  const s = exemple();
  const id = { lea: ["Léa", "f", "la cousine"], tom: ["Tom", "m", "le frère"], zoe: ["Zoé", "f", "la voisine"] };
  let t = JSON.stringify({ ...s, personnages: undefined });
  for (const [pid, [n]] of Object.entries(id)) for (const x of new Set([n, n.toLowerCase()])) if (x !== pid) t = t.replaceAll(x, `{${pid}.prenom}`);
  const r = JSON.parse(t);
  r.fiche.identites = true;
  r.personnages = s.personnages.map((p) => {
    let q = JSON.stringify({ ...p, id: undefined, nom: undefined });
    for (const [pid, [n]] of Object.entries(id)) for (const x of new Set([n, n.toLowerCase()])) if (x !== pid) q = q.replaceAll(x, `{${pid}.prenom}`);
    q = JSON.parse(q);
    const i = id[p.id];
    return { id: p.id, nom: p.nom, ...(i ? { identite: { prenom: i[0], genre: i[1] }, role: i[2] } : {}), ...q };
  });
  r.personnages[0].presentation = "{lea:Le cousin|La cousine}, gourmand{lea:|e}.";
  return r;
}

test("identités réelles : repères, accords, noms des joueurs dans la vue ; vérificateur des repères", async () => {
  const { remplacer, tableIdentites, personnaliser } = await import("../worker/src/moteur/identites.js");
  const { verifierScenario } = await import("../worker/src/scenario/verifier.js");
  const s = exempleIdentites();
  const v0 = verifierScenario(s);
  assert.ok(v0.ok, v0.erreurs.join("\n"));
  const table = tableIdentites(s, new Map([["lea", { prenom: "Paul", nom: "Martin", genre: "m" }]]));
  assert.equal(remplacer("{lea} · {lea.prenom} · {lea.nom} · {lea:il|elle} · {tom:il|elle} · {x} · a{2}", table), "Paul Martin · Paul · Martin · il · il · {x} · a{2}");
  assert.equal(JSON.stringify(personnaliser(exemple())), JSON.stringify(exemple()), "sans repère : contenu identique");

  const joueurs = [{ compteId: "c_a", pseudo: "Julie", identite: { prenom: "Claire", nom: "Durand", genre: "f" } },
    { compteId: "c_b", pseudo: "Marc", identite: { prenom: "Paul", nom: "", genre: "m" } }];
  const p = partieSimulee({ joueurs, scenario: s });
  ok(await p.d.initialiser({ partie: { id: "K7RX", titre: "x" }, scenario: s, joueurs, reglages: p.reglages, maintenant: T0, graine: 7 }));
  const etat = p.d.exporter().etat;
  const qui = (pid) => joueurs.find((j) => etat.joueurs[j.compteId].personnage === pid);
  const coupable = qui("lea");
  const vue = ok(await p.d.vue(coupable.compteId));
  const nomCoupable = [coupable.identite.prenom, coupable.identite.nom].filter(Boolean).join(" ");
  assert.deepEqual(vue.moi.identite, coupable.identite);
  assert.equal(vue.moi.personnage.nom, nomCoupable);
  assert.equal(vue.moi.personnage.presentation, coupable.identite.genre === "f" ? "La cousine, gourmande." : "Le cousin, gourmand.");
  const autre = joueurs.find((j) => j !== coupable);
  const rolesAutre = etat.joueurs[autre.compteId].personnage;
  assert.equal(vue.personnages.find((x) => x.id === rolesAutre).nom, [autre.identite.prenom, autre.identite.nom].filter(Boolean).join(" "));
  const libre = ["tom", "zoe"].find((x) => x !== rolesAutre);
  assert.equal(vue.personnages.find((x) => x.id === libre).nom, exemple().personnages.find((x) => x.id === libre).nom, "rôle libre : nom par défaut");
  assert.ok(!JSON.stringify(vue).includes("{lea"), "aucun repère dans la vue");

  // Vérificateur : repère inconnu, accord sans genre, nom en dur d'un rôle jouable.
  const m = exempleIdentites();
  m.indices[0].texte = "Une miette près de {inconnu} et {mamie:lui|elle}. Léa était là.";
  const e = verifierScenario(m).erreurs.join("\n");
  assert.match(e, /repère inconnu « \{inconnu\} »/);
  assert.match(e, /accord « \{mamie:lui\|elle\} » sur un personnage sans genre/);
  assert.match(e, /nom du rôle jouable « lea » écrit en dur/);
});

test("plusieurs crimes : tirage par la graine, variante imposée, coupables tirés attribués à des joueurs", () => {
  const s = deuxCrimes();
  const j2 = [{ compteId: "a", pseudo: "A" }, { compteId: "b", pseudo: "B" }];
  const vus = new Set();
  for (let g = 0; g < 30; g++) {
    const e = creerEtat(s, { mode: "suspects", duree: "soiree" }, j2, g, { maintenant: T0 });
    assert.deepEqual(Object.keys(e.tirage), ["gateau", "vase"]);
    vus.add(e.tirage.vase);
    const roles = Object.values(e.joueurs).map((x) => x.personnage).sort();
    assert.deepEqual(roles, ["lea", e.tirage.vase].sort(), "les deux coupables tirés sont joués");
    assert.deepEqual(e, creerEtat(s, { mode: "suspects", duree: "soiree" }, j2, g, { maintenant: T0 }), "même graine, même tirage");
  }
  assert.deepEqual([...vus].sort(), ["tom", "zoe"], "chaque variante sort");
  const impose = creerEtat(s, { mode: "suspects" }, j2, 1, { maintenant: T0, variantes: { vase: "zoe" } });
  assert.equal(impose.tirage.vase, "zoe");
  // Même tirage d'attribution qu'au format à un crime : le hasard des variantes a son propre flux.
  const un = creerEtat(exemple(), { mode: "suspects" }, j2, 5, { maintenant: T0 });
  const deux = creerEtat(s, { mode: "suspects" }, j2, 5, { maintenant: T0 });
  assert.equal(un.ordre.find((c) => un.joueurs[c].personnage === "lea"), deux.ordre.find((c) => deux.joueurs[c].personnage === "lea"));
});

test("plusieurs crimes : vue, indices de la variante tirée, vote par crime, révélation et points par crime", () => {
  const s = deuxCrimes();
  const j3 = [{ compteId: "a", pseudo: "A" }, { compteId: "b", pseudo: "B" }, { compteId: "c", pseudo: "C" }];
  const e = creerEtat(s, { mode: "suspects", duree: "soiree" }, j3, 4, { maintenant: T0, variantes: { vase: "tom" } });
  const qui = (pid) => e.ordre.find((c) => e.joueurs[c].personnage === pid);
  const [lea, tom, zoe] = ["lea", "tom", "zoe"].map(qui);
  const vue = (c) => vueJoueur(e, s, c);
  assert.deepEqual(vue(zoe).vote.crimes.map((c) => c.id), ["gateau", "vase"]);
  assert.equal(vue(zoe).vote.crimes[1].question, "Qui a cassé le vase de l'entrée ?");
  assert.deepEqual(vue(tom).moi.personnage.coupableDe, [{ id: "vase", nom: "Le vase" }]);
  assert.equal(vue(tom).moi.personnage.role, "coupable");
  assert.ok(vue(tom).moi.personnage.sait.some((t) => t.includes("Il a renversé le vase")), "le coupable sait ce qu'il a fait");
  assert.deepEqual(vue(zoe).moi.personnage.coupableDe, []);
  assert.ok(!JSON.stringify(vue(zoe)).includes("Elle a renversé le vase"), "secret d'une variante non tirée absent");
  for (const c of [lea, tom, zoe]) {
    const t = JSON.stringify(vue(c));
    assert.ok(!t.includes("tirage") && !t.includes("variante"), "tirage jamais exposé");
    for (const cr of s.verite.crimes) for (const v of cr.variantes) assert.ok(!t.includes(v.modeOperatoire) && !t.includes(v.mobile), "aucune vérité");
  }
  // Fouille : seul l'indice de la variante tirée est sous le paillasson.
  const f = agir(e, s, zoe, { route: "actions", type: "fouiller", element: "entree-paillasson" }, T0);
  assert.deepEqual(f.resultat.indices.map((i) => i.id), ["lacet-tom"]);

  e.phase = "vote";
  assert.throws(() => agir(e, s, zoe, { route: "vote", coupable: "lea", justification: "x" }, T0), /chaque question/);
  assert.throws(() => agir(e, s, zoe, { route: "vote", crimes: { gateau: { coupable: "lea", justification: "Les miettes." } } }, T0), /vase/);
  const voter = (c, g, v) => agir(e, s, c, { route: "vote", crimes: { gateau: { coupable: g, justification: "Les miettes." }, vase: { coupable: v, justification: "Le lacet." } } }, T0 + 1);
  const r = voter(zoe, "lea", "tom").resultat.vote;
  assert.deepEqual(r.crimes.vase, { coupable: "tom", justification: "Le lacet." });
  assert.equal(r.coupable, "lea", "premier crime à la racine");
  voter(lea, "zoe", "zoe");
  voter(tom, "zoe", "lea");
  assert.deepEqual(vue(zoe).vote.monVote.crimes.gateau, { coupable: "lea", justification: "Les miettes." });
  assert.equal(vue(zoe).vote.votants, 3);

  const rev = reveler(e, s, { notes: { [zoe]: { gateau: 4, vase: 3 } } });
  assert.deepEqual(rev.crimes.map((c) => [c.id, c.coupable.id, c.coupable.compteId]), [["gateau", "lea", lea], ["vase", "tom", tom]]);
  assert.equal(rev.coupable.id, "lea");
  assert.equal(rev.crimes[1].coupable.modeOperatoire, s.verite.crimes[1].variantes[0].modeOperatoire);
  assert.deepEqual(Object.fromEntries(rev.crimes[1].votes.map((v) => [v.compteId, v.juste])), { [lea]: false, [tom]: false, [zoe]: true });
  const sc = (c) => rev.scores.find((x) => x.compteId === c);
  assert.deepEqual(sc(zoe).parCrime, { gateau: { bonCoupable: 3, justification: 4, trompes: 0 }, vase: { bonCoupable: 3, justification: 3, trompes: 0 } });
  assert.equal(sc(zoe).detail.bonCoupable, 6);
  assert.equal(sc(tom).parCrime.vase.trompes, 2, "Tom a trompé Léa sur le vase");
  assert.equal(sc(tom).parCrime.vase.bonCoupable, 0, "pas de point pour un vote sur son propre crime");
  assert.equal(rev.titres.find((t) => t.id === "fin-limier").compteId, zoe);
});

test("plusieurs crimes : de bout en bout, scénario projeté stocké, l'IA ne reçoit que la vérité tirée", async () => {
  const p = partieSimulee({ scenario: deuxCrimes() });
  const { d, horloge } = p;
  p.reglages.rythme = "hote";
  const contextes = [];
  const juger = d.ia.juger.bind(d.ia), raconter = d.ia.raconter.bind(d.ia);
  d.ia.juger = (c) => { contextes.push(c); return juger(c); };
  d.ia.raconter = (t, c) => { if (t === "revelation") contextes.push(c); return raconter(t, c); };
  ok(await d.initialiser({ partie: { id: "K7RX", titre: "x", hoteId: "c_a" }, scenario: p.scenario, joueurs: p.joueurs, reglages: p.reglages, maintenant: T0, graine: 11 }));
  const etat0 = d.exporter().etat;
  const tire = etat0.tirage.vase, autre = tire === "tom" ? "zoe" : "tom";
  const variante = (id) => p.scenario.verite.crimes[1].variantes.find((v) => v.id === id);
  while (d.exporter().etat.phase === "jeu") ok(await d.forcer((horloge.t += MIN)));
  for (const c of etat0.ordre) {
    ok(await d.agir(c, { route: "vote", crimes: { gateau: { coupable: "lea", justification: "Les miettes sur le banc." }, vase: { coupable: tire, justification: "L'indice sous le paillasson." } } }));
  }
  await d.avancer((horloge.t += MIN));
  const rev = ok(await d.agir("c_a", { route: "revelation" }));
  assert.equal(rev.crimes[1].coupable.id, tire);
  assert.equal(rev.crimes[1].coupable.modeOperatoire, variante(tire).modeOperatoire);
  const jugements = contextes.filter((c) => c.type === "justification");
  assert.deepEqual([...new Set(jugements.map((c) => c.crime.nom))].sort(), ["Le gâteau", "Le vase"], "une justification jugée par crime");
  const tout = JSON.stringify(contextes);
  assert.ok(tout.includes(variante(tire).modeOperatoire));
  assert.ok(!tout.includes(variante(autre).modeOperatoire) && !tout.includes(variante(autre).mobile), "vérité non tirée jamais envoyée à l'IA");
  assert.ok(rev.scores.every((s) => s.parCrime.gateau && s.parCrime.vase));
});
