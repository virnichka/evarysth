// Vérificateur d'un scénario (après le schéma) : références, plan, chronologie, solution unique, indices atteignables
// pour chaque réglage annoncé, garde-fous et réponses de secours. Fonction pure, sans dépendance (Worker et Node).
// Détail des règles : jeu/docs/scenario.md (« Vérificateur »).
import { REGLAGES, REPERE, LIMITES, sitesDe, voisins } from "../../../site/commun/contrat.js";
import { personnaliser } from "../moteur/identites.js";
import { crimesDe, projeter, combinaisons as combinaisonsDeVariantes } from "../moteur/verites.js";
import { tourReel } from "../moteur/temps.js";
import { valider } from "./schema.js";
import schemaScenario from "../../../schema/scenario.schema.json" with { type: "json" };

/** Texte comparable pour les motifs interdits : minuscules, sans accents, apostrophes droites. */
export const normaliser = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’‘]/g, "'").toLowerCase();

const NB_COMBINAISONS_MAX = 400;

/**
 * @param scenario scénario complet
 * @returns {{ ok: boolean, erreurs: string[], avertissements: string[] }}
 */
export function verifierScenario(scenario) {
  const r = valider(schemaScenario, scenario);
  if (!r.ok) return { ok: false, erreurs: r.erreurs.map((e) => `schéma ${e}`), avertissements: [] };
  const erreurs = [];
  const avertissements = [];
  const err = (m) => { if (!erreurs.includes(m)) erreurs.push(m); };
  const avert = (m) => { if (!avertissements.includes(m)) avertissements.push(m); };
  verifierReperes(scenario, err);
  verifierCrimes(scenario, err);
  if (erreurs.length) return { ok: false, erreurs, avertissements };

  // Chaque combinaison de variantes (une par crime) se contrôle comme un scénario à part ; un message propre à certaines
  // combinaisons les cite.
  const combis = combinaisonsDeVariantes(scenario);
  const connus = new Set(scenario.indices.map((i) => i.id));
  const resultats = combis.map((t) => verifierProjection(projeter(scenario, t), connus));
  const nomCombi = (t) => Object.entries(t).map(([c, v]) => `${c}.${v}`).join(" + ");
  const fusionner = (cle, ajouter) => {
    const ou = new Map();
    resultats.forEach((x, k) => { for (const m of x[cle]) ou.set(m, [...(ou.get(m) || []), k]); });
    for (const [m, ks] of ou) ajouter(ks.length === combis.length ? m : `${m} [variantes ${ks.map((k) => nomCombi(combis[k])).join(" ; ")}]`);
  };
  fusionner("erreurs", err);
  fusionner("avertissements", avert);
  return { ok: erreurs.length === 0, erreurs, avertissements };
}

/** Forme des crimes et des variantes, références `crime.variante` (sur le scénario tel qu'écrit). */
function verifierCrimes(scenario, err) {
  const v = scenario.verite;
  const unique = ["coupable", "mobile", "modeOperatoire", "chronologie"];
  if (v.crimes && unique.some((k) => k in v)) err("vérité : « crimes » et les champs d'un crime à la fois");
  if (!v.crimes && unique.some((k) => !(k in v))) err(`vérité : ${unique.filter((k) => !(k in v)).join(", ")} requis (ou « crimes »)`);
  if (!v.crimes && !unique.every((k) => k in v)) return;
  const crimes = crimesDe(scenario);
  if (crimes.length > LIMITES.crimesMax) err(`vérité : ${crimes.length} crimes, ${LIMITES.crimesMax} au plus`);
  const persos = new Set(scenario.personnages.map((p) => p.id));
  const cles = new Set();
  const vusCrimes = new Set();
  for (const c of crimes) {
    if (vusCrimes.has(c.id)) err(`crime « ${c.id} » en double`);
    vusCrimes.add(c.id);
    if (c.variantes.length > LIMITES.variantesParCrime) err(`crime « ${c.id} » : ${c.variantes.length} variantes, ${LIMITES.variantesParCrime} au plus`);
    for (const x of c.variantes) {
      const cle = `${c.id}.${x.id}`;
      if (cles.has(cle)) err(`variante « ${cle} » en double`);
      cles.add(cle);
      for (const pid of [...Object.keys(x.sait || {}), ...Object.keys(x.cache || {})]) {
        if (!persos.has(pid)) err(`variante « ${cle} » : personnage inconnu « ${pid} »`);
      }
    }
  }
  const refs = (liste, ou) => { for (const x of liste || []) if (!cles.has(x)) err(`${ou} : variante inconnue « ${x} »`); };
  for (const i of scenario.indices) {
    refs(i.apparition?.variantes, `indice « ${i.id} »`);
    if (i.crime && !vusCrimes.has(i.crime)) err(`indice « ${i.id} » : crime inconnu « ${i.crime} »`);
  }
  for (const e of scenario.evenements || []) refs(e.variantes, `événement « ${e.id} »`);
}

/** Contrôles d'un scénario projeté sur une combinaison de variantes ; `connus` : indices de toutes les variantes. */
function verifierProjection(projete, connus) {
  const erreurs = [];
  const avertissements = [];
  const err = (m) => { if (!erreurs.includes(m)) erreurs.push(m); };
  const avert = (m) => { if (!avertissements.includes(m)) avertissements.push(m); };
  // Le reste se contrôle sur le scénario aux identités par défaut (repères remplacés), tel qu'une partie le verrait.
  const s = personnaliser(projete);

  // --- Identifiants uniques et index -------------------------------------------------------------------------------
  const par = (liste, quoi) => {
    const m = new Map();
    for (const x of liste) { if (m.has(x.id)) err(`${quoi} « ${x.id} » en double`); m.set(x.id, x); }
    return m;
  };
  const lieux = par(s.lieux, "pièce");
  const personnages = par(s.personnages, "personnage");
  const indices = par(s.indices, "indice");
  par(s.evenements, "événement");
  const elements = new Map();
  for (const l of s.lieux) for (const e of l.elements) {
    if (elements.has(e.id)) err(`élément « ${e.id} » en double`);
    elements.set(e.id, { ...e, lieu: l.id });
  }
  const refLieu = (id, ou) => { if (!lieux.has(id)) err(`${ou} : pièce inconnue « ${id} »`); };
  const refPerso = (id, ou) => { if (!personnages.has(id)) err(`${ou} : personnage inconnu « ${id} »`); };
  const refIndice = (id, ou) => { if (!indices.has(id) && !connus.has(id)) err(`${ou} : indice inconnu « ${id} »`); };
  const nom = (id) => personnages.get(id)?.nom ?? id;

  // --- Plan : liaisons, départ, verrous, dessin ---------------------------------------------------------------------
  const departs = s.lieux.filter((l) => l.depart);
  if (departs.length > 1) err(`plusieurs pièces de départ : ${departs.map((l) => l.id).join(", ")}`);
  if (!departs.length) avert(`aucune pièce de départ : « ${s.lieux[0].id} » (la première) en tient lieu`);
  const depart = (departs[0] || s.lieux[0]).id;
  if (lieux.get(depart)?.verrou) err(`la pièce de départ « ${depart} » ne peut pas être verrouillée`);
  for (const l of s.lieux) {
    for (const v of l.liaisons) {
      if (v === l.id) { err(`pièce « ${l.id} » : liée à elle-même`); continue; }
      if (!lieux.has(v)) { err(`pièce « ${l.id} » : liaison vers une pièce inconnue « ${v} »`); continue; }
      if (!lieux.get(v).liaisons.includes(l.id)) err(`liaison non réciproque : « ${l.id} » → « ${v} » sans retour`);
    }
    if (l.verrou) refIndice(l.verrou.indice, `verrou de « ${l.id} »`);
    const plan = s.sites?.find((x) => x.id === l.site)?.plan ?? s.habillage?.plan;
    if (plan && l.plan && (l.plan.x + l.plan.l > plan.l || l.plan.y + l.plan.h > plan.h)) avert(`pièce « ${l.id} » : dépasse du plan`);
    if (!l.elements.length) avert(`pièce « ${l.id} » : aucun élément à fouiller`);
    for (const e of l.elements) {
      if (e.zone && (e.zone.x + e.zone.l > 100 || e.zone.y + e.zone.h > 100)) avert(`élément « ${e.id} » : zone hors de la vue (en %)`);
    }
  }

  // --- Sites : rattachement des salles, entrées, pas de liaison d'un site à l'autre ---------------------------------
  if (s.sites?.length) {
    const sites = par(s.sites, "site");
    for (const l of s.lieux) {
      if (!l.site) err(`pièce « ${l.id} » : site manquant (le scénario a des sites)`);
      else if (!sites.has(l.site)) err(`pièce « ${l.id} » : site inconnu « ${l.site} »`);
      for (const v of l.liaisons) {
        const autre = lieux.get(v);
        if (autre && l.site && autre.site && autre.site !== l.site) err(`liaison entre deux sites : « ${l.id} » → « ${v} » (on change de site par son entrée)`);
      }
    }
    for (const x of s.sites) {
      const salles = s.lieux.filter((l) => l.site === x.id);
      if (!salles.length) err(`site « ${x.id} » : aucune salle`);
      const entrees = salles.filter((l) => l.entree);
      if (entrees.length > 1) err(`site « ${x.id} » : plusieurs salles d'entrée (${entrees.map((l) => l.id).join(", ")})`);
    }
  } else {
    for (const l of s.lieux) {
      if (l.site) err(`pièce « ${l.id} » : site « ${l.site} » alors que le scénario n'a pas de sites`);
      if (l.entree) err(`pièce « ${l.id} » : salle d'entrée alors que le scénario n'a pas de sites`);
    }
  }

  // --- Personnages ---------------------------------------------------------------------------------------------------
  const jouables = s.personnages.filter((p) => p.jouable).map((p) => p.id);
  for (const p of s.personnages) {
    const ou = `personnage « ${p.id} »`;
    for (const lid of Object.values(p.emploiDuTemps)) refLieu(lid, `${ou}, emploi du temps`);
    for (const c of p.cache || []) {
      if (c.cedeSi?.indice) {
        refIndice(c.cedeSi.indice, `${ou}, secret « ${c.id} »`);
        if (!c.aveu) avert(`${ou}, secret « ${c.id} » : cède sans aveu écrit`);
        if (!p.secours.indices?.[c.cedeSi.indice]) avert(`${ou}, secret « ${c.id} » : aucune réponse de secours à l'indice « ${c.cedeSi.indice} »`);
      }
      if (!c.mensonge) avert(`${ou}, secret « ${c.id} » : pas de mensonge écrit`);
    }
    for (const iid of Object.keys(p.secours.indices || {})) refIndice(iid, `${ou}, réponses de secours`);
    if (!p.secours.esquive?.length) avert(`${ou} : aucune esquive de secours`);
    if (!p.secours.defaut.some((t) => t.trim())) err(`${ou} : réponses de secours vides`);
    if (p.jouable && !p.objectifSecret) avert(`${ou} : jouable sans objectif secret`);
    for (const ini of p.initiatives || []) if (!ini.texte.trim()) err(`${ou} : initiative vide`);
  }

  // --- Indices et événements -------------------------------------------------------------------------------------------
  const revelesPar = new Map(); // indice → événements qui le révèlent
  for (const ev of s.evenements) {
    const ou = `événement « ${ev.id} »`;
    for (const pid of ev.pour || []) refPerso(pid, ou);
    for (const [pid, lid] of Object.entries(ev.deplace || {})) { refPerso(pid, `${ou}, déplacement`); refLieu(lid, `${ou}, déplacement`); }
    for (const iid of ev.revele || []) { refIndice(iid, ou); revelesPar.set(iid, [...(revelesPar.get(iid) || []), ev]); }
  }
  if (!s.evenements.some((e) => e.tour === 0)) avert("aucun récit de départ (événement du tour 0)");
  for (const i of s.indices) {
    const ou = `indice « ${i.id} »`;
    if (i.lieu) refLieu(i.lieu, ou);
    if (i.element) {
      const e = elements.get(i.element);
      if (!e) err(`${ou} : élément inconnu « ${i.element} »`);
      else if (i.lieu && e.lieu !== i.lieu) err(`${ou} : l'élément « ${i.element} » n'est pas dans la pièce « ${i.lieu} »`);
    } else if (i.lieu) err(`${ou} : pièce sans élément où le trouver`);
    for (const pid of i.depart || []) refPerso(pid, `${ou}, départ`);
    for (const pid of [...(i.accuse || []), ...(i.disculpe || [])]) refPerso(pid, ou);
    for (const pid of i.accuse || []) if (i.disculpe?.includes(pid)) err(`${ou} : accuse et disculpe « ${pid} »`);
    for (const rid of i.apparition?.requiert || []) { refIndice(rid, `${ou}, prérequis`); if (rid === i.id) err(`${ou} : se requiert lui-même`); }
    if (!i.element && !i.depart?.length && !revelesPar.has(i.id)) err(`${ou} : introuvable (ni élément, ni départ, ni événement)`);
    const d = i.apparition?.difficultes;
    if (d && !d.some((x) => s.fiche.difficultes.includes(x))) avert(`${ou} : n'apparaît dans aucune difficulté annoncée`);
  }
  // Prérequis sans cycle.
  const etatCycle = new Map();
  const cycle = (id) => {
    if (etatCycle.get(id) === 1) return true;
    if (etatCycle.get(id) === 2) return false;
    etatCycle.set(id, 1);
    const c = (indices.get(id)?.apparition?.requiert || []).some((x) => indices.has(x) && cycle(x));
    etatCycle.set(id, 2);
    return c;
  };
  for (const i of s.indices) if (cycle(i.id)) { err(`prérequis en cycle autour de l'indice « ${i.id} »`); break; }

  // --- Vérité et chronologie (par crime) ------------------------------------------------------------------------------
  const crimes = s.verite.crimes;
  const plusieurs = crimes.length > 1;
  const etiq = (c) => (plusieurs ? `crime « ${c.id} », ` : "");
  for (const cr of crimes) {
    refPerso(cr.coupable, `${etiq(cr)}vérité, coupable`);
    // Heures en minutes absolues : la chronologie est dans l'ordre, un recul de plus de 12 h passe au lendemain.
    let jour = 0, avant = null;
    const minutes = cr.chronologie.map((f) => {
      const [h, m] = f.heure.split(":").map(Number);
      let x = jour + h * 60 + m;
      if (avant != null && x < avant - 12 * 60) { jour += 24 * 60; x += 24 * 60; }
      avant = x;
      return x;
    });
    const vus = new Map(); // personnage → [{ heure, minute, lieu }]
    cr.chronologie.forEach((f, rang) => {
      const ou = `${etiq(cr)}chronologie ${f.heure}`;
      refPerso(f.personnage, ou);
      refLieu(f.lieu, ou);
      for (const t of f.temoins || []) { refPerso(t, `${ou}, témoin`); if (t === f.personnage) err(`${ou} : ${nom(t)} est témoin de son propre fait`); }
      for (const pid of [f.personnage, ...(f.temoins || [])]) vus.set(pid, [...(vus.get(pid) || []), { heure: f.heure, minute: minutes[rang], lieu: f.lieu }]);
    });
    for (const [pid, faits] of vus) {
      for (let k = 1; k < faits.length; k++) {
        if (faits[k].minute < faits[k - 1].minute) err(`${etiq(cr)}chronologie : ${nom(pid)} remonte le temps (${faits[k - 1].heure} puis ${faits[k].heure})`);
      }
      for (let a = 0; a < faits.length; a++) for (let b = a + 1; b < faits.length; b++) {
        if (faits[a].minute === faits[b].minute && faits[a].lieu !== faits[b].lieu) {
          err(`${etiq(cr)}chronologie : ${nom(pid)} à deux endroits à ${faits[a].heure} (« ${faits[a].lieu} » et « ${faits[b].lieu} »)`);
        }
      }
    }
    if (!cr.chronologie.some((f) => f.personnage === cr.coupable)) avert(`${etiq(cr)}chronologie : aucun fait du coupable`);
  }

  // --- Une seule solution (par crime) ---------------------------------------------------------------------------------
  const duCrime = (cr) => (i) => (i.crime || crimes[0].id) === cr.id;
  const vraisDe = new Map(crimes.map((cr) => [cr.id, s.indices.filter((i) => i.vrai && duCrime(cr)(i))]));
  const accusantsDe = new Map(crimes.map((cr) => [cr.id, vraisDe.get(cr.id).filter((i) => i.accuse?.includes(cr.coupable))]));
  for (const cr of crimes) {
    const vrais = vraisDe.get(cr.id);
    if (!accusantsDe.get(cr.id).length) err(`${etiq(cr)}solution : aucun indice vrai n'accuse le coupable`);
    for (const i of vrais) {
      for (const pid of i.accuse || []) if (pid !== cr.coupable) err(`${etiq(cr)}solution : l'indice vrai « ${i.id} » accuse un innocent (« ${pid} »)`);
      if (i.disculpe?.includes(cr.coupable)) err(`${etiq(cr)}solution : l'indice vrai « ${i.id} » disculpe le coupable`);
    }
    for (const i of s.indices.filter((x) => !x.vrai && duCrime(cr)(x))) {
      if (i.disculpe?.includes(cr.coupable)) avert(`fausse piste « ${i.id} » : disculpe le coupable (à démentir par un indice vrai)`);
      for (const pid of i.accuse || []) {
        if (pid === cr.coupable) avert(`fausse piste « ${i.id} » : accuse le coupable (elle ne trompe pas)`);
        else if (!vrais.some((x) => x.disculpe?.includes(pid))) err(`fausse piste « ${i.id} » : aucun indice vrai ne disculpe « ${pid} »`);
      }
    }
  }
  const faussesPistes = s.indices.filter((i) => !i.vrai).length;
  if (s.indices.length >= 6 && !faussesPistes) avert("aucune fausse piste");

  // --- Modes et nombre de joueurs --------------------------------------------------------------------------------------
  const f = s.fiche;
  if (f.joueurs.min > f.joueurs.max) err(`fiche : joueurs min (${f.joueurs.min}) > max (${f.joueurs.max})`);
  if (f.joueurs.max > jouables.length) err(`fiche : ${f.joueurs.max} joueurs annoncés pour ${jouables.length} personnages jouables`);
  for (const cr of crimes) if (f.modes.includes("suspects") && !jouables.includes(cr.coupable)) err(`${etiq(cr)}mode Suspects : le coupable doit être jouable`);
  for (const d of f.durees) if (!REGLAGES.durees.some((x) => x.id === d)) err(`fiche : durée inconnue « ${d} »`);

  // --- Emplois du temps pour 3 et 5 tours ------------------------------------------------------------------------------
  const nbToursAnnonces = [...new Set([3, 5, ...f.durees.map((d) => REGLAGES.durees.find((x) => x.id === d)?.tours).filter(Boolean)])];
  for (const p of s.personnages) {
    for (const N of nbToursAnnonces) {
      const parTour = new Map();
      for (const [t, lid] of Object.entries(p.emploiDuTemps)) {
        const k = tourReel(Number(t), N);
        if (parTour.has(k) && parTour.get(k) !== lid) avert(`personnage « ${p.id} » : en ${N} tours, deux entrées au tour ${k} (« ${lid} » l'emporte)`);
        parTour.set(k, lid);
      }
    }
    for (const ini of p.initiatives || []) {
      const lieuNomme = s.lieux.find((l) => normaliser(ini.texte).includes(normaliser(l.nom)));
      if (lieuNomme && !p.jouable) {
        const ou = lieuAuTour(s, p, ini.tour, 5);
        if (ou !== lieuNomme.id) avert(`personnage « ${p.id} » : son initiative du tour ${ini.tour} donne rendez-vous en « ${lieuNomme.id} » où il n'est pas`);
      }
    }
  }

  // --- Garde-fous ----------------------------------------------------------------------------------------------------------
  const interdits = s.garde.interdits;
  if (!interdits.length) err("garde : aucun motif interdit");
  for (const [k, g] of interdits.entries()) {
    for (const m of g.motifs) if (normaliser(m).trim().length < 3) err(`garde ${k} : motif trop court « ${m} »`);
    for (const pid of g.sauf || []) refPerso(pid, `garde ${k}`);
  }
  for (const cr of crimes) {
    const prenoms = normaliser(nom(cr.coupable)).split(/\s+/).filter((x) => x.length > 2);
    if (!interdits.some((g) => !g.sauf?.length && g.motifs.some((m) => prenoms.some((x) => normaliser(m).includes(x))))) {
      avert(`${etiq(cr)}garde : aucun motif ne protège le nom du coupable`);
    }
  }
  const interditPour = (pid, texte) => {
    const t = normaliser(texte);
    for (const g of interdits) {
      if (g.sauf?.includes(pid)) continue;
      const m = g.motifs.find((x) => t.includes(normaliser(x)));
      if (m) return m;
    }
    return null;
  };
  for (const p of s.personnages) {
    const sec = p.secours;
    const tous = [...sec.defaut, ...(sec.esquive || []), ...Object.values(sec.indices || {}), ...(p.initiatives || []).map((i) => i.texte)];
    for (const t of tous) {
      const m = interditPour(p.id, t);
      if (m) err(`personnage « ${p.id} » : une réponse écrite contient le motif interdit « ${m} »`);
    }
  }

  // --- Atteignabilité pour chaque réglage annoncé ------------------------------------------------------------------------
  if (!erreurs.length) {
    const combis = combinaisons(s, jouables, [...new Set(crimes.map((c) => c.coupable))]);
    if (combis.tronque) avert(`trop de combinaisons de joueurs : ${NB_COMBINAISONS_MAX} contrôlées`);
    const echecs = new Map(); // message → nombre de réglages
    const noter = (m, reglage) => { const e = echecs.get(m) || { n: 0, reglage }; e.n++; echecs.set(m, e); };
    const warnsCombi = new Map();
    const noterAvert = (m, reglage) => { if (!warnsCombi.has(m)) warnsCombi.set(m, reglage); };
    for (const duree of f.durees) {
      const N = REGLAGES.durees.find((x) => x.id === duree)?.tours;
      if (!N) continue;
      for (const difficulte of f.difficultes) {
        for (const joues of combis.liste) {
          const reglage = `${duree}, ${difficulte}, joués : ${joues.join(", ")}`;
          const a = atteignable(s, { N, difficulte, joues, depart, lieux, indices, elements });
          for (const l of s.lieux) {
            if (a.lieux.has(l.id)) continue;
            const cle = l.verrou ? indices.get(l.verrou.indice) : null;
            if (cle?.element && elements.get(cle.element)?.lieu === l.id) noter(`pièce « ${l.id} » : sa clé « ${cle.id} » est à l'intérieur`, reglage);
            else noter(`pièce « ${l.id} » inaccessible`, reglage);
          }
          for (const cr of crimes) {
            const vrais = vraisDe.get(cr.id);
            const preuves = accusantsDe.get(cr.id).filter((i) => a.indices.has(i.id));
            if (!preuves.length) noter(`${etiq(cr)}aucun indice vrai accusant le coupable n'est atteignable`, reglage);
            else if (preuves.length === 1) noterAvert(`${etiq(cr)}un seul indice vrai accusant le coupable est atteignable`, reglage);
            else if (preuves.every((i) => a.indices.get(i.id) >= N) && N > 1) noterAvert(`${etiq(cr)}les preuves contre le coupable n'apparaissent qu'au dernier tour`, reglage);
            for (const i of s.indices.filter((x) => !x.vrai && duCrime(cr)(x) && a.indices.has(x.id))) {
              for (const pid of i.accuse || []) {
                if (pid !== cr.coupable && !vrais.some((x) => x.disculpe?.includes(pid) && a.indices.has(x.id))) {
                  noterAvert(`fausse piste « ${i.id} » : rien d'atteignable ne disculpe « ${pid} »`, reglage);
                }
              }
            }
            // Budget d'actions : fouilles et pièces à parcourir pour la preuve la moins chère (prérequis et clés compris).
            if (preuves.length) {
              const cout = Math.min(...preuves.map((i) => coutIndice(s, i.id, { indices, elements, lieux, depart, a })));
              const budget = joues.length * (s.regles.actionsParTour) * N;
              if (cout > budget) noter(`${etiq(cr)}preuve hors de portée : ${cout} actions au moins pour ${budget} disponibles`, reglage);
            }
          }
        }
      }
    }
    for (const [m, e] of echecs) err(`${m} (${e.n} réglage${e.n > 1 ? "s" : ""}, ex. ${e.reglage})`);
    for (const [m, reglage] of warnsCombi) avert(`${m} (ex. ${reglage})`);
    // Un secret qui cède doit pouvoir être forcé : son indice est atteignable dans au moins un réglage.
    const jamais = new Set(s.indices.map((i) => i.id));
    for (const difficulte of f.difficultes) for (const joues of combis.liste) {
      for (const id of atteignable(s, { N: 5, difficulte, joues, depart, lieux, indices, elements }).indices.keys()) jamais.delete(id);
    }
    for (const id of jamais) avert(`indice « ${id} » : jamais atteignable`);
    for (const p of s.personnages) for (const c of p.cache || []) {
      if (c.cedeSi?.indice && jamais.has(c.cedeSi.indice)) avert(`personnage « ${p.id} », secret « ${c.id} » : l'indice qui le fait céder n'est jamais atteignable`);
    }
  }

  return { ok: erreurs.length === 0, erreurs, avertissements };
}

/** Pièce d'un personnage au tour `t` (base 5) d'une partie en N tours, d'après son emploi du temps. */
function lieuAuTour(s, p, t, N) {
  const k = tourReel(t, N);
  let lieu = null;
  for (const [x, lid] of Object.entries(p.emploiDuTemps).map(([x, l]) => [Number(x), l]).sort((a, b) => a[0] - b[0])) {
    if (tourReel(x, N) <= k) lieu = lid;
  }
  for (const ev of s.evenements) if (ev.deplace?.[p.id] && tourReel(ev.tour, N) <= k) lieu = ev.deplace[p.id];
  return lieu ?? Object.values(p.emploiDuTemps)[0];
}

/**
 * Ensembles de personnages joués pour chaque nombre de joueurs annoncé ; mode Suspects : les coupables tirés (jouables),
 * dans l'ordre des crimes, autant qu'il y a de joueurs (comme l'attribution du moteur).
 */
function combinaisons(s, jouables, coupablesTires) {
  const liste = [];
  const suspects = s.fiche.modes.includes("suspects");
  const coupables = suspects ? coupablesTires.filter((c) => jouables.includes(c)) : [];
  const vus = new Set();
  for (let n = s.fiche.joueurs.min; n <= Math.min(s.fiche.joueurs.max, jouables.length); n++) {
    const imposes = coupables.slice(0, n);
    const autres = jouables.filter((p) => !imposes.includes(p));
    const k = n - imposes.length;
    const rec = (debut, choix) => {
      if (liste.length >= NB_COMBINAISONS_MAX) return;
      if (choix.length === k) {
        const joues = [...imposes, ...choix];
        const cle = [...joues].sort().join();
        if (!vus.has(cle)) { vus.add(cle); liste.push(joues); }
        return;
      }
      for (let i = debut; i < autres.length; i++) rec(i + 1, [...choix, autres[i]]);
    };
    rec(0, []);
  }
  return { liste, tronque: liste.length >= NB_COMBINAISONS_MAX };
}

/**
 * Pièces et indices atteignables (tour réel au plus tôt) pour un réglage : départ, événements, fouilles avec prérequis,
 * clés. Les joueurs se montrent leurs indices : un indice détenu par l'un sert à tous.
 */
function atteignable(s, { N, difficulte, joues, depart, lieux, indices, elements }) {
  const permis = (i) => !i.apparition?.difficultes || i.apparition.difficultes.includes(difficulte);
  const tourMin = (i) => Math.max(1, i.apparition?.tourMin ? Math.ceil((N * i.apparition.tourMin) / 5) : 1);
  const obt = new Map(); // indice → tour
  const ouverts = new Map([[depart, 1]]); // pièce → tour
  const prendre = (id, t) => { if (t <= N && (!obt.has(id) || obt.get(id) > t)) { obt.set(id, t); return true; } return false; };
  for (const i of s.indices) if (permis(i) && i.depart?.some((p) => joues.includes(p))) prendre(i.id, 1);
  for (const ev of s.evenements) {
    if (ev.pour && !ev.pour.some((p) => joues.includes(p))) continue;
    for (const iid of ev.revele || []) { const i = indices.get(iid); if (i && permis(i)) prendre(iid, Math.max(1, tourReel(ev.tour, N))); }
  }
  let change = true;
  while (change) {
    change = false;
    for (const [lid, t] of [...ouverts]) {
      for (const vid of voisins(s, lid)) {
        const l = lieux.get(vid);
        if (!l) continue;
        const tc = l.verrou ? obt.get(l.verrou.indice) : 1;
        if (tc == null) continue;
        const tv = Math.max(t, tc);
        if (!ouverts.has(vid) || ouverts.get(vid) > tv) { ouverts.set(vid, tv); change = true; }
      }
    }
    for (const i of s.indices) {
      if (!i.element || !permis(i)) continue;
      const tl = ouverts.get(elements.get(i.element).lieu);
      if (tl == null) continue;
      const req = i.apparition?.requiert || [];
      if (!req.every((x) => obt.has(x))) continue;
      const t = Math.max(tl, tourMin(i), ...req.map((x) => obt.get(x)));
      if (prendre(i.id, t)) change = true;
    }
  }
  return { lieux: ouverts, indices: obt };
}

/** Coût minimal estimé (actions) d'un indice : fouilles distinctes et pièces à traverser, prérequis et clés compris. */
function coutIndice(s, id, { indices, elements, lieux, depart, a }) {
  const fouilles = new Set();
  const pieces = new Set();
  const voir = (iid, pile = new Set()) => {
    const i = indices.get(iid);
    if (!i || pile.has(iid)) return;
    pile.add(iid);
    if (i.depart?.length || !i.element) return; // remis ou révélé : gratuit (ou non fouillable)
    fouilles.add(i.element);
    const lid = elements.get(i.element).lieu;
    for (const p of cheminVers(s, depart, lid)) {
      pieces.add(p);
      const l = lieux.get(p);
      if (l.verrou) voir(l.verrou.indice, pile);
    }
    for (const r of i.apparition?.requiert || []) if (a.indices.has(r)) voir(r, pile);
  };
  voir(id);
  pieces.delete(depart);
  return fouilles.size + pieces.size;
}

/** Plus court chemin de pièces (liaisons et changements de site par l'entrée), départ compris. */
function cheminVers(s, depart, cible) {
  const parents = new Map([[depart, null]]);
  const file = [depart];
  while (file.length) {
    const x = file.shift();
    if (x === cible) break;
    for (const v of voisins(s, x)) if (!parents.has(v)) { parents.set(v, x); file.push(v); }
  }
  const route = [];
  for (let x = cible; x != null && parents.has(x); x = parents.get(x)) route.unshift(x);
  return route;
}

/**
 * Compare un scénario à son décor public (`scenarios/<id>.public.json`) : mêmes pièces, éléments et personnages.
 * @returns string[] écarts
 */
export function comparerDecor(scenario, decor) {
  const ecarts = [];
  const ids = (l) => l.map((x) => x.id).join(", ");
  if (decor.id !== scenario.id) ecarts.push(`identifiant : « ${decor.id} » dans le décor, « ${scenario.id} » dans le scénario`);
  if (ids(decor.lieux) !== ids(scenario.lieux)) ecarts.push("pièces différentes du décor public");
  if (ids(sitesDe(decor)) !== ids(sitesDe(scenario))) ecarts.push("sites différents du décor public");
  for (const l of decor.lieux) {
    const x = scenario.lieux.find((y) => y.id === l.id);
    if (!x) continue;
    if (ids(l.elements) !== ids(x.elements)) ecarts.push(`pièce « ${l.id} » : éléments différents du décor public`);
    if (JSON.stringify(l.liaisons) !== JSON.stringify(x.liaisons)) ecarts.push(`pièce « ${l.id} » : liaisons différentes du décor public`);
    if ((l.site ?? null) !== (x.site ?? null) || !!l.entree !== !!x.entree) ecarts.push(`pièce « ${l.id} » : site ou entrée différents du décor public`);
    if (!!l.verrou !== !!x.verrou) ecarts.push(`pièce « ${l.id} » : verrou différent du décor public`);
  }
  if (ids(decor.personnages) !== ids(scenario.personnages)) ecarts.push("personnages différents du décor public");
  for (const p of decor.personnages) {
    const x = scenario.personnages.find((y) => y.id === p.id);
    if (x && (x.nom !== p.nom || x.jouable !== p.jouable)) ecarts.push(`personnage « ${p.id} » : nom ou statut jouable différent du décor public`);
  }
  return ecarts;
}

/** Textes d'un scénario avec leur chemin (pour les messages d'erreur). */
function* textes(v, chemin = "") {
  if (typeof v === "string") yield [chemin, v];
  else if (Array.isArray(v)) for (const [i, x] of v.entries()) yield* textes(x, `${chemin}[${i}]`);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) yield* textes(x, chemin ? `${chemin}.${k}` : k);
}

/** Repères (docs/scenario.md, « Identités des joueurs ») : connus, accords possibles, noms des rôles jouables jamais en dur. */
function verifierReperes(s, err) {
  const persos = new Map(s.personnages.map((p) => [p.id, p]));
  const ids = new Set([...persos.keys()]);
  const motCle = (t) => normaliser(t).replace(/[^a-z0-9' -]/g, " ");
  const enDur = [];
  if (s.fiche.identites) {
    for (const p of s.personnages.filter((x) => x.jouable)) {
      if (!p.identite) err(`personnage « ${p.id} » : jouable sans identité par défaut (fiche.identites)`);
      if (!p.role) err(`personnage « ${p.id} » : jouable sans rôle (fiche.identites)`);
      const noms = [p.nom, p.identite?.prenom, p.identite?.nom].filter((x) => x && x.length > 2);
      for (const n of noms) enDur.push([p.id, n, new RegExp(`(^|[^a-z0-9])${motCle(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`)]);
    }
  }
  for (const [chemin, t] of textes(s)) {
    if (/^personnages\[\d+\]\.(id|nom|identite\.(prenom|nom|genre))$/.test(chemin)) continue;
    for (const m of t.matchAll(REPERE)) {
      const [, id, , masc] = m;
      if (!ids.has(id)) {
        if (/^[a-z][a-z0-9-]*$/.test(id) && !/^garde\./.test(chemin)) err(`${chemin} : repère inconnu « ${m[0]} »`);
        continue;
      }
      if (masc !== undefined && !persos.get(id).identite?.genre) err(`${chemin} : accord « ${m[0]} » sur un personnage sans genre (identite.genre)`);
    }
    if (enDur.length && !/^[a-z0-9-]+$/.test(t)) { // un identifiant (référence) n'est pas un texte
      const brut = motCle(t.replace(REPERE, " "));
      for (const [pid, n, re] of enDur) if (re.test(brut)) err(`${chemin} : nom du rôle jouable « ${pid} » écrit en dur (« ${n} ») : utilisez un repère`);
    }
  }
}
