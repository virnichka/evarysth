// Vérificateur de scénario (lot E) : l'exemple passe, chaque variante cassée est refusée avec un message clair ;
// parties simulées avec le moteur. Le scénario privé local (scenarios/prives/, ignoré par git) est contrôlé s'il existe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { verifierScenario, comparerDecor, normaliser } from "../worker/src/scenario/verifier.js";
import { simulerPartie } from "../outils/simulation.mjs";
import { exempleUnCrime, exemple as exempleComplet } from "./outils/scenarios.mjs";

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), "utf8"));
// Format à un crime (verite d'avant les crimes multiples) ; le scénario à deux crimes : `deuxCrimes`.
const exemple = exempleUnCrime, deuxCrimes = exempleComplet;
const casse = (modifier) => { const s = exemple(); modifier(s); return verifierScenario(s); };
const echoue = (r, motif) => {
  assert.equal(r.ok, false, "le scénario devrait être refusé");
  assert.ok(r.erreurs.some((e) => motif.test(e)), `aucune erreur ne correspond à ${motif} :\n${r.erreurs.join("\n")}`);
};
const perso = (s, id) => s.personnages.find((p) => p.id === id);
const indice = (s, id) => s.indices.find((i) => i.id === id);
const lieu = (s, id) => s.lieux.find((l) => l.id === id);

test("exemple : valide", () => {
  const r = verifierScenario(exemple());
  assert.deepEqual(r.erreurs, []);
  assert.equal(r.ok, true);
});

test("schéma d'abord : un champ inconnu ou manquant arrête la vérification", () => {
  echoue(casse((s) => { s.inconnu = 1; }), /^schéma .*champ inconnu/);
  echoue(casse((s) => { delete s.verite; }), /^schéma .*verite/);
});

test("références : pièces, éléments, personnages, indices, prérequis, verrous, témoins, sauf, secours", () => {
  echoue(casse((s) => { lieu(s, "entree").liaisons.push("grenier"); }), /pièce inconnue « grenier »/);
  echoue(casse((s) => { indice(s, "assiette-vide").element = "cuisine-four"; }), /élément inconnu/);
  echoue(casse((s) => { indice(s, "assiette-vide").lieu = "jardin"; }), /n'est pas dans la pièce « jardin »/);
  echoue(casse((s) => { indice(s, "miettes-banc").accuse = ["paul"]; }), /personnage inconnu « paul »/);
  echoue(casse((s) => { indice(s, "emballage").apparition.requiert = ["fantome"]; }), /prérequis : indice inconnu « fantome »/);
  echoue(casse((s) => { lieu(s, "jardin").verrou = { indice: "cle" }; }), /verrou de « jardin » : indice inconnu/);
  echoue(casse((s) => { s.verite.chronologie[0].temoins = ["tom", "paul"]; }), /témoin : personnage inconnu « paul »/);
  echoue(casse((s) => { s.garde.interdits[0].sauf = ["paul"]; }), /garde 0 : personnage inconnu/);
  echoue(casse((s) => { perso(s, "tom").secours.indices = { fantome: "…" }; }), /réponses de secours : indice inconnu/);
  echoue(casse((s) => { perso(s, "lea").emploiDuTemps["2"] = "grenier"; }), /emploi du temps : pièce inconnue/);
  echoue(casse((s) => { s.evenements[1].deplace = { tom: "grenier" }; }), /déplacement : pièce inconnue/);
  echoue(casse((s) => { s.indices.push({ ...indice(s, "assiette-vide") }); }), /indice « assiette-vide » en double/);
  echoue(casse((s) => { delete indice(s, "emballage").element; delete indice(s, "emballage").lieu; }), /introuvable/);
  echoue(casse((s) => { indice(s, "emballage").apparition.requiert = ["miettes-banc"]; indice(s, "miettes-banc").apparition = { requiert: ["emballage"] }; }), /cycle/);
});

test("plan : liaisons réciproques, départ unique et ouvert, pièces accessibles, clé hors de la pièce qu'elle ouvre", () => {
  echoue(casse((s) => { lieu(s, "cuisine").liaisons = []; }), /liaison non réciproque : « entree » → « cuisine »/);
  echoue(casse((s) => { lieu(s, "jardin").depart = true; }), /plusieurs pièces de départ/);
  echoue(casse((s) => { lieu(s, "entree").verrou = { indice: "assiette-vide" }; }), /pièce de départ .* verrouillée/);
  // Pièce isolée : inaccessible.
  echoue(casse((s) => { s.lieux.push({ id: "cave", nom: "Cave", site: "maison", liaisons: [], elements: [] }); }), /pièce « cave » inaccessible/);
  // Clé enfermée dans la pièce qu'elle ouvre.
  echoue(casse((s) => { lieu(s, "jardin").verrou = { indice: "miettes-banc" }; }), /pièce « jardin » : sa clé « miettes-banc » est à l'intérieur/);
  // Clé ailleurs : valide.
  const ok = casse((s) => { lieu(s, "jardin").verrou = { indice: "assiette-vide" }; });
  assert.deepEqual(ok.erreurs, []);
});

test("sites : rattachement des salles, entrée unique, pas de liaison d'un site à l'autre, accès par l'entrée", () => {
  echoue(casse((s) => { delete lieu(s, "fournil").site; }), /pièce « fournil » : site manquant/);
  echoue(casse((s) => { lieu(s, "fournil").site = "kebab"; }), /pièce « fournil » : site inconnu « kebab »/);
  echoue(casse((s) => { s.sites.push({ id: "kebab", nom: "Le kebab" }); }), /site « kebab » : aucune salle/);
  echoue(casse((s) => { lieu(s, "fournil").entree = true; }), /site « boulangerie » : plusieurs salles d'entrée/);
  echoue(casse((s) => { s.sites.push({ id: "maison", nom: "Bis" }); }), /site « maison » en double/);
  echoue(casse((s) => { lieu(s, "boutique").liaisons.push("jardin"); lieu(s, "jardin").liaisons.push("boutique"); }), /liaison entre deux sites : « boutique » → « jardin »/);
  echoue(casse((s) => { delete s.sites; }), /pièce « boutique » : site « boulangerie » alors que le scénario n'a pas de sites/);
  // Entrée verrouillée par une clé rangée derrière elle : site entier inaccessible.
  echoue(casse((s) => { lieu(s, "boutique").verrou = { indice: "ticket" }; }), /pièce « boutique » : sa clé « ticket » est à l'intérieur/);
  echoue(casse((s) => { lieu(s, "boutique").verrou = { indice: "ticket" }; }), /pièce « fournil » inaccessible/);
  // La preuve dans l'autre site : atteignable en changeant de site (1 action), jusqu'au fournil par l'entrée.
  const ailleurs = casse((s) => { const m = indice(s, "miettes-banc"); m.lieu = "fournil"; m.element = "fournil-four"; });
  assert.deepEqual(ailleurs.erreurs, []);
  // Sans `sites` : un site implicite, comme avant.
  const seul = casse((s) => { delete s.sites; s.lieux = s.lieux.filter((l) => !l.site || l.site === "maison"); for (const l of s.lieux) delete l.site;
    s.indices = s.indices.filter((i) => i.id !== "ticket"); s.personnages = s.personnages.filter((p) => p.id !== "boulanger"); });
  assert.deepEqual(seul.erreurs, []);
});

test("chronologie : personne à deux endroits à la même heure, retour dans le temps, minuit", () => {
  echoue(casse((s) => { s.verite.chronologie.push({ heure: "15:30", personnage: "mamie", lieu: "cuisine", fait: "x", temoins: ["tom"] }); }), /Tom à deux endroits à 15:30/);
  echoue(casse((s) => { s.verite.chronologie.push({ heure: "14:00", personnage: "lea", lieu: "jardin", fait: "x" }); }), /Léa remonte le temps/);
  const nuit = casse((s) => { s.verite.chronologie.push({ heure: "23:50", personnage: "lea", lieu: "jardin", fait: "x" }, { heure: "00:10", personnage: "lea", lieu: "jardin", fait: "y" }); });
  assert.deepEqual(nuit.erreurs, []);
});

test("solution unique : les indices vrais convergent sur le coupable, chaque fausse piste est démentie", () => {
  echoue(casse((s) => { indice(s, "miettes-banc").accuse = []; }), /aucun indice vrai n'accuse le coupable/);
  echoue(casse((s) => { indice(s, "assiette-vide").accuse = ["tom"]; }), /l'indice vrai « assiette-vide » accuse un innocent/);
  echoue(casse((s) => { indice(s, "assiette-vide").disculpe = ["lea"]; }), /disculpe le coupable/);
  echoue(casse((s) => { indice(s, "emballage").accuse = ["tom"]; }), /fausse piste « emballage » : aucun indice vrai ne disculpe « tom »/);
  const dementie = casse((s) => { indice(s, "emballage").accuse = ["tom"]; indice(s, "assiette-vide").disculpe = ["tom"]; });
  assert.deepEqual(dementie.erreurs, []);
});

test("indices suffisants pour chaque durée et difficulté, sans hasard", () => {
  // La seule preuve n'apparaît pas en Difficile.
  echoue(casse((s) => { indice(s, "miettes-banc").apparition = { difficultes: ["facile", "normale"] }; }), /aucun indice vrai accusant le coupable n'est atteignable .*difficile/);
  // Prérequis jamais atteignable dans une difficulté.
  echoue(casse((s) => { indice(s, "miettes-banc").apparition = { requiert: ["emballage"] }; }), /aucun indice vrai accusant .*facile/);
  // Indice de départ remis à un personnage qui n'est pas toujours joué : dépend de l'attribution.
  echoue(casse((s) => { const m = indice(s, "miettes-banc"); delete m.element; delete m.lieu; m.depart = ["mamie"]; }), /aucun indice vrai accusant/);
  // Budget d'actions trop court.
  echoue(casse((s) => { s.regles.actionsParTour = 1; s.lieux.push({ id: "a", nom: "A", site: "maison", liaisons: ["jardin", "b"], elements: [] }, { id: "b", nom: "B", site: "maison", liaisons: ["a", "c"], elements: [] }, { id: "c", nom: "C", site: "maison", liaisons: ["b", "d"], elements: [] }, { id: "d", nom: "D", site: "maison", liaisons: ["c"], elements: [{ id: "d-x", nom: "X" }] }); lieu(s, "jardin").liaisons.push("a"); indice(s, "miettes-banc").element = "d-x"; indice(s, "miettes-banc").lieu = "d"; indice(s, "miettes-banc").apparition = { requiert: ["assiette-vide"] }; s.fiche.durees = ["3j"]; }), /preuve hors de portée/);
});

test("modes et joueurs annoncés jouables, garde-fous, réponses de secours", () => {
  echoue(casse((s) => { s.fiche.joueurs.max = 4; }), /4 joueurs annoncés pour 3 personnages jouables/);
  echoue(casse((s) => { perso(s, "lea").jouable = false; s.fiche.joueurs.max = 2; }), /coupable doit être jouable/);
  echoue(casse((s) => { s.garde.interdits = []; }), /aucun motif interdit/);
  echoue(casse((s) => { s.garde.interdits[0].motifs.push("x "); }), /motif trop court/);
  echoue(casse((s) => { perso(s, "tom").secours.defaut = ["Ah, c'était moi, en fait."]; }), /« tom » : une réponse écrite contient le motif interdit/);
  echoue(casse((s) => { perso(s, "tom").secours.defaut = ["  "]; }), /réponses de secours vides/);
  // Le coupable peut avouer ce qui lui est permis (sauf).
  assert.deepEqual(casse((s) => { perso(s, "lea").secours.defaut.push("Bon, c'était moi."); }).erreurs, []);
  assert.equal(normaliser("Éléonore L’a Vu"), "eleonore l'a vu");
});

test("décor public : mêmes identifiants que le scénario", () => {
  const s = exemple();
  const decor = { id: s.id, sites: s.sites, lieux: s.lieux.map(({ id, site, entree, liaisons, verrou, elements }) => ({ id, site, entree, liaisons, verrou, elements: elements.map((e) => ({ id: e.id })) })), personnages: s.personnages.map(({ id, nom, jouable }) => ({ id, nom, jouable })) };
  assert.deepEqual(comparerDecor(s, decor), []);
  decor.personnages[0].nom = "Autre";
  decor.lieux.pop();
  assert.equal(comparerDecor(s, decor).length, 2);
  decor.lieux[0].site = "boulangerie";
  assert.ok(comparerDecor(s, decor).some((e) => /« entree » : site ou entrée différents/.test(e)));
  assert.ok(comparerDecor(s, { ...decor, sites: undefined }).includes("sites différents du décor public"));
});

test("partie simulée (exemple) : 2 et 3 joueurs, Soirée et 3 jours, révélation complète", () => {
  for (const duree of ["soiree", "3j"]) for (const joueurs of [2, 3]) {
    const r = simulerPartie(exemple(), { joueurs, duree, graine: 4 });
    assert.equal(r.etat.tour, r.etat.nbTours);
    assert.equal(r.revelation.coupable.id, "lea");
    assert.equal(r.votes.length, joueurs);
    assert.equal(r.justes, r.enqueteurs, `${duree}, ${joueurs} joueurs : les enquêteurs trouvent le coupable`);
  }
});

const PRIVE = new URL("../scenarios/prives/manoir-grevin.json", import.meta.url);
test("scénario privé local (s'il existe) : valide, conforme au décor public, résolu en 2 et 6 joueurs", { skip: !existsSync(PRIVE) && "pas de scénario privé local" }, () => {
  const s = JSON.parse(readFileSync(PRIVE, "utf8"));
  const r = verifierScenario(s);
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(comparerDecor(s, lire("../scenarios/manoir-grevin.public.json")), []);
  for (const duree of ["soiree", "3j"]) for (const joueurs of [2, 6]) {
    const p = simulerPartie(s, { joueurs, duree, graine: 2 });
    assert.equal(p.justes, p.enqueteurs, `${duree}, ${joueurs} joueurs`);
  }
});

test("plusieurs crimes : l'exemple à deux crimes passe ; références, formes et bornes contrôlées", () => {
  assert.deepEqual(verifierScenario(deuxCrimes()).erreurs, []);
  const casse2 = (modifier) => { const s = deuxCrimes(); modifier(s); return verifierScenario(s); };
  const echoue2 = (r, motif) => { assert.equal(r.ok, false); assert.ok(r.erreurs.some((e) => motif.test(e)), `attendu ${motif}, reçu ${JSON.stringify(r.erreurs)}`); };
  const vase = (s) => s.verite.crimes[1];
  const ind = (s, id) => s.indices.find((i) => i.id === id);
  echoue2(casse2((s) => { s.verite.coupable = "lea"; }), /« crimes » et les champs d'un crime/);
  echoue2(casse((s) => { delete s.verite.mobile; }), /mobile requis/);
  echoue2(casse2((s) => { ind(s, "lacet-tom").apparition.variantes = ["vase.paul"]; }), /variante inconnue « vase\.paul »/);
  echoue2(casse2((s) => { ind(s, "lacet-tom").crime = "vol"; }), /crime inconnu « vol »/);
  echoue2(casse2((s) => { vase(s).variantes[0].cache.paul = []; }), /variante « vase\.tom » : personnage inconnu « paul »/);
  echoue2(casse2((s) => { vase(s).variantes.push(...[1, 2, 3].map((k) => ({ ...vase(s).variantes[0], id: `v${k}` }))); }), /5 variantes, 4 au plus/);
  echoue2(casse2((s) => { s.verite.crimes.push({ ...vase(s), id: "c3" }, { ...vase(s), id: "c4" }); }), /4 crimes, 3 au plus/);
  // Un défaut propre à une variante est rapporté avec elle, sans toucher l'autre.
  const r = casse2((s) => { ind(s, "fil-echarpe").accuse = []; });
  assert.ok(r.erreurs.some((e) => /crime « vase », solution : aucun indice vrai n'accuse le coupable \[variantes gateau\.a \+ vase\.zoe\]/.test(e)), JSON.stringify(r.erreurs));
  assert.ok(!r.erreurs.some((e) => e.includes("vase.tom")));
  // Un indice vrai du vase n'accuse pas d'innocent du gâteau : la solution se juge crime par crime.
  echoue2(casse2((s) => { ind(s, "lacet-tom").crime = "gateau"; }), /crime « gateau », solution : l'indice vrai « lacet-tom » accuse un innocent/);
  echoue2(casse2((s) => { vase(s).variantes[1].coupable = "mamie"; }), /crime « vase », mode Suspects : le coupable doit être jouable \[variantes gateau\.a \+ vase\.zoe\]/);
});

test("plusieurs crimes : parties simulées pour chaque combinaison de variantes, chaque crime résolu", () => {
  for (const vase of ["tom", "zoe"]) for (const duree of ["soiree", "3j"]) for (const joueurs of [2, 3]) {
    const r = simulerPartie(deuxCrimes(), { joueurs, duree, graine: 4, variantes: { vase } });
    assert.deepEqual(r.revelation.crimes.map((c) => c.coupable.id), ["lea", vase]);
    assert.ok(r.etat.ordre.some((c) => r.etat.joueurs[c].personnage === vase), "le coupable du vase est joué");
    assert.equal(r.justes, r.enqueteurs, `${vase}, ${duree}, ${joueurs} joueurs`);
  }
});
