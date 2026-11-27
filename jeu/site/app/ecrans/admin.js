// Administration minimale (rôle admin) : hôtes, parties, consommation d'IA.
import { h, vider } from "../dom.js";
import { get, post, del } from "../api.js";
import { entete, bouton, annonce, confirmer, texteErreur } from "../ui.js";
import { ligneDePartie } from "./accueil.js";

const bloc = (titre, ...c) => h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, titre), c);
async function charger(zone, f) {
  try { vider(zone).append(await f()); }
  catch (e) { vider(zone).append(h("p", { class: e.bientot ? "doux" : "erreur-champ" }, texteErreur(e))); }
}

export function admin(ctx) {
  if (ctx.compte.role !== "admin") {
    vider(ctx.racine).append(entete("Administration", { retour: "/" }), h("main", { class: "page" }, h("p", { class: "carte" }, "Réservé à l'administration.")));
    return;
  }
  const hotes = h("div"), parties = h("div"), ia = h("div");
  const email = h("input", { type: "email", name: "email", placeholder: "ami@exemple.fr", autocomplete: "off" });
  const ajout = h("form", { class: "rangee", style: { marginTop: "10px" } }, h("label", { class: "champ", style: { flex: "1 1 200px", margin: 0 } }, h("span", { class: "visuel-masque" }, "E-mail du nouvel hôte"), email), h("button", { class: "btn", type: "submit" }, "Ajouter"));
  const majHotes = () => charger(hotes, async () => {
    const { hotes: liste = [] } = await get("/api/admin/hotes");
    return liste.length ? h("ul", { class: "liste" }, liste.map((x) => h("li", { class: "ligne" },
      h("div", { class: "ligne-texte" }, h("b", {}, x.pseudo || x.email), h("span", {}, x.email)),
      bouton("Retirer", async () => {
        if (!(await confirmer("Retirer ce rôle d'hôte ?", `${x.email} ne pourra plus créer de partie.`, "Retirer", { danger: true }))) return;
        await del(`/api/admin/hotes/${encodeURIComponent(x.id || x.compteId)}`); majHotes();
      }, { class: "btn discret petit" })))) : h("p", { class: "doux" }, "Aucun hôte.");
  });
  ajout.addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await post("/api/admin/hotes", { email: email.value.trim() }); email.value = ""; annonce("Hôte ajouté."); majHotes(); }
    catch (x) { annonce(texteErreur(x), "erreur"); }
  });

  const code = h("input", { name: "code", maxlength: 4, placeholder: "Code", autocapitalize: "characters", style: { width: "7em" } });
  const arret = h("form", { class: "rangee", style: { marginTop: "10px" } }, h("label", {}, h("span", { class: "visuel-masque" }, "Code de la partie à arrêter"), code), h("button", { class: "btn danger", type: "submit" }, "Arrêter la partie"));
  arret.addEventListener("submit", async (e) => {
    e.preventDefault();
    const c = code.value.trim().toUpperCase();
    if (!c || !(await confirmer("Arrêter la partie ?", `La partie ${c} sera arrêtée pour tous les joueurs.`, "Arrêter", { danger: true }))) return;
    try { await post(`/api/admin/parties/${encodeURIComponent(c)}/arreter`); annonce("Partie arrêtée."); majParties(); }
    catch (x) { annonce(texteErreur(x), "erreur"); }
  });
  // Tour suivant (ou clôture du vote) d'une partie en cours, quel que soit son rythme : pour tester à son rythme.
  const codeTour = h("input", { name: "code", maxlength: 4, placeholder: "Code", autocapitalize: "characters", style: { width: "7em" } });
  const tour = h("form", { class: "rangee", style: { marginTop: "10px" } }, h("label", {}, h("span", { class: "visuel-masque" }, "Code de la partie à faire avancer"), codeTour), h("button", { class: "btn", type: "submit" }, "Tour suivant"));
  tour.addEventListener("submit", async (e) => {
    e.preventDefault();
    const c = codeTour.value.trim().toUpperCase();
    if (!c || !(await confirmer("Passer au tour suivant ?", `La partie ${c} avance tout de suite pour tous les joueurs ; au dernier tour, le vote est clos.`, "Avancer"))) return;
    try {
      const r = await post(`/api/parties/${encodeURIComponent(c)}/avancer`);
      annonce(["cloture", "revelation"].includes(r.phase) ? `${c} : votes clos, la vérité s'écrit.` : r.phase === "vote" ? `${c} : dernier tour, vote ouvert.` : `${c} : tour ${r.tour}.`);
      majParties();
    } catch (x) { annonce(texteErreur(x), "erreur"); }
  });
  const majParties = () => charger(parties, async () => {
    const { parties: liste } = await get("/api/parties");
    return liste.length ? h("ul", { class: "liste" }, liste.map(ligneDePartie)) : h("p", { class: "doux" }, "Aucune partie.");
  });
  const majIA = () => charger(ia, async () => {
    const d = await get("/api/admin/ia");
    const chiffre = (t, v) => h("div", { class: "carte plate" }, h("span", { class: "doux petit" }, t), h("b", {}, v));
    const euros = (x) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(x || 0);
    return [h("p", { class: "doux" }, `Journée du ${d.jour}`),
      h("div", { class: "chiffres" }, chiffre("Appels", String(d.appels ?? 0)), chiffre("Coût estimé", euros(d.coutEstime)),
        ...Object.entries(d.plafonds || {}).map(([k, v]) => chiffre(`Plafond : ${k}`, String(v)))),
      d.parFournisseur ? h("table", { class: "tableau", style: { marginTop: "12px" } },
        h("thead", {}, h("tr", {}, h("th", {}, "Fournisseur"), h("th", {}, "Appels"), h("th", {}, "Coût"))),
        h("tbody", {}, Object.entries(d.parFournisseur).map(([k, v]) => h("tr", {}, h("td", {}, k), h("td", {}, String(v?.appels ?? v)), h("td", {}, euros(v?.coutEstime)))))) : null];
  });

  vider(ctx.racine).append(entete("Administration", { retour: "/" }), h("main", { class: "page" },
    bloc("Hôtes", h("p", { class: "doux" }, "Les hôtes peuvent créer des parties."), hotes, ajout),
    bloc("Parties", parties, h("p", { class: "doux", style: { margin: "12px 0 0" } }, "Tour suivant : l'histoire avance sans attendre l'échéance (ou le vote se clôt au dernier tour)."), tour, arret),
    bloc("Consommation d'IA", ia)));
  majHotes(); majParties(); majIA();
}
