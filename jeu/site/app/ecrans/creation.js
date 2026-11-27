// Création de partie (un seul écran) : seules les combinaisons de la fiche du scénario et de REGLAGES (v1) sont proposées.
import { h, vider } from "../dom.js";
import { get, post } from "../api.js";
import { entete, chargement, blocErreur, texteErreur } from "../ui.js";
import { REGLAGES, LIMITES } from "../../commun/contrat.js";

export async function creation(ctx) {
  const corps = h("main", { class: "page" }, chargement());
  vider(ctx.racine).append(entete("Nouvelle partie", { retour: "/" }), corps);
  if (!["hote", "admin"].includes(ctx.compte.role)) { vider(corps).append(h("p", { class: "carte" }, "Seuls les hôtes peuvent créer une partie. Demandez à l'administrateur de vous ouvrir ce droit.")); return; }
  let scenarios;
  try { scenarios = (await get("/api/scenarios")).scenarios; }
  catch (e) { vider(corps).append(blocErreur(e, ctx.recharger)); return; }
  if (!ctx.actuel()) return;
  if (!scenarios.length) { vider(corps).append(h("p", { class: "carte" }, "Aucun scénario n'est encore disponible.")); return; }

  const D = REGLAGES.defaut;
  /** Heure du récit : seulement pour une durée en jours au rythme automatique. */
  const avecHeure = (duree, rythme) => rythme !== "hote" && !REGLAGES.durees.find((d) => d.id === duree)?.minutesParTour;
  const form = h("form", { class: "carte", novalidate: true });
  const groupe = (nom, legende, options, defaut) => {
    const v = options.some((o) => o.id === defaut) ? defaut : options[0]?.id;
    return h("fieldset", {}, h("legend", {}, legende), h("div", { class: "choix" }, options.map((o) => h("label", {},
      h("input", { type: "radio", name: nom, value: o.id, checked: o.id === v }),
      h("span", {}, o.nom), o.aide ? h("small", {}, o.aide) : null))));
  };
  const zone = h("div");
  const err = h("p", { class: "erreur-champ", role: "alert", hidden: true });

  const remplir = () => {
    const sc = scenarios.find((x) => x.id === form.scenario?.value) || scenarios.find((x) => x.id === D.scenario) || scenarios[0];
    const f = sc.fiche;
    const filtre = (liste, ids) => liste.filter((o) => o.v1 !== false && (!ids || ids.includes(o.id)));
    const durees = filtre(REGLAGES.durees, f.durees);
    const jmin = Math.max(LIMITES.joueursMin, f.joueurs?.min || LIMITES.joueursMin);
    const jmax = Math.min(LIMITES.joueursMax, f.joueurs?.max || LIMITES.joueursMax);
    const nb = h("input", { type: "number", name: "maxJoueurs", min: jmin, max: jmax, value: jmax, inputmode: "numeric" });
    const heure = h("input", { type: "time", name: "heureRecit", value: D.heureRecit, step: 900 });
    const blocHeure = h("label", { class: "champ" }, h("span", {}, "Heure à laquelle l'histoire avance chaque jour (heure de Paris)"), heure);
    vider(zone).append(
      h("p", { class: "recit doux" }, f.accroche),
      groupe("mode", "Mode", filtre(REGLAGES.modes, f.modes), D.mode),
      groupe("duree", "Durée", durees, D.duree),
      groupe("rythme", "Rythme", REGLAGES.rythmes, D.rythme),
      blocHeure,
      groupe("ton", "Ton", filtre(REGLAGES.tons, f.tons), D.ton),
      groupe("difficulte", "Difficulté", filtre(REGLAGES.difficultes, f.difficultes), D.difficulte),
      h("label", { class: "champ" }, h("span", {}, `Nombre de joueurs au plus (${jmin} à ${jmax})`), nb));
    const majHeure = () => { blocHeure.hidden = !avecHeure(form.duree.value, form.rythme.value); };
    zone.addEventListener("change", (e) => { if (e.target.name === "duree" || e.target.name === "rythme") majHeure(); });
    majHeure();
  };

  form.append(
    h("label", { class: "champ" }, h("span", {}, "Scénario"),
      h("select", { name: "scenario", onchange: remplir }, scenarios.map((x) => h("option", { value: x.id, selected: x.id === D.scenario }, x.fiche.titre)))),
    zone, err, h("button", { class: "btn plein", type: "submit" }, "Créer la partie"));
  remplir();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.hidden = true;
    const v = (n) => form.elements[n]?.value;
    const sc = scenarios.find((x) => x.id === v("scenario"));
    const jmin = Math.max(LIMITES.joueursMin, sc.fiche.joueurs?.min || 2), jmax = Math.min(LIMITES.joueursMax, sc.fiche.joueurs?.max || 10);
    const maxJoueurs = Number(v("maxJoueurs"));
    if (!(maxJoueurs >= jmin && maxJoueurs <= jmax)) { err.textContent = `Nombre de joueurs entre ${jmin} et ${jmax}.`; err.hidden = false; return; }
    const corpsReq = { scenario: sc.id, mode: v("mode"), duree: v("duree"), rythme: v("rythme"), ton: v("ton"), difficulte: v("difficulte"), maxJoueurs };
    if (avecHeure(corpsReq.duree, corpsReq.rythme)) corpsReq.heureRecit = v("heureRecit") || D.heureRecit;
    const b = form.querySelector("[type=submit]");
    b.disabled = true;
    try { const { partie } = await post("/api/parties", corpsReq); ctx.aller(`/partie/${partie.id}/attente`, { remplacer: true }); }
    catch (x) { err.textContent = texteErreur(x); err.hidden = false; }
    finally { b.disabled = false; }
  });
  vider(corps).append(form);
}
