// Accueil : mes parties (en cours, en attente, terminées), créer ou rejoindre.
import { h, vider, quand } from "../dom.js";
import { get } from "../api.js";
import { entete, lien, chargement, blocErreur } from "../ui.js";

const ETATS = { en_cours: "En cours", attente: "En attente", finie: "Terminée", arretee: "Arrêtée" };

export function ligneDePartie(p) {
  const detail = p.etat === "en_cours"
    ? `${p.tour ? `Tour ${p.tour} sur ${p.nbTours}` : p.nbTours ? `${p.nbTours} tours` : "Partie lancée"}${p.phase === "vote" ? " · vote ouvert" : p.prochainTourLe ? ` · suite ${quand(p.prochainTourLe)}` : ""}`
    : p.etat === "attente" ? `${p.nbInscrits} inscrit${p.nbInscrits > 1 ? "s" : ""} · hôte : ${p.hote?.pseudo || "?"}` : `Code ${p.id}`;
  return h("li", {}, lien(`/partie/${p.id}`, { class: "ligne" },
    h("div", { class: "ligne-texte" }, h("b", {}, p.titre), h("span", {}, detail)),
    h("span", { class: ["pastille", p.etat === "en_cours" && "vin", p.etat === "attente" && "vert"] }, ETATS[p.etat] || p.etat)));
}

export async function accueil(ctx) {
  const { compte } = ctx;
  const corps = h("main", { class: "page" }, chargement());
  vider(ctx.racine).append(entete("Mes enquêtes", { sousTitre: `Bonsoir, ${compte.pseudo || "enquêteur"}` }), corps);
  let parties;
  try { parties = (await get("/api/parties")).parties; }
  catch (e) { vider(corps).append(blocErreur(e, ctx.recharger)); return; }
  if (!ctx.actuel()) return;

  const groupes = [["Parties en cours", (p) => p.etat === "en_cours"], ["En attente de joueurs", (p) => p.etat === "attente"], ["Terminées", (p) => p.etat === "finie" || p.etat === "arretee"]];
  const code = h("input", { name: "code", maxlength: 4, autocomplete: "off", autocapitalize: "characters", placeholder: "K7RX", class: "code-saisie", style: { letterSpacing: ".3em" } });
  const rejoindre = h("form", { class: "carte" },
    h("h2", { style: { marginTop: 0 } }, "Rejoindre une partie"),
    h("label", { class: "champ" }, h("span", {}, "Code reçu de l'hôte (4 caractères)"), code),
    h("button", { class: "btn discret plein", type: "submit" }, "Voir l'invitation"));
  rejoindre.addEventListener("submit", (e) => {
    e.preventDefault();
    const c = code.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (c.length === 4) ctx.aller(`/p/${c}`); else code.focus();
  });

  vider(corps).append(
    ["hote", "admin"].includes(compte.role) ? h("div", { class: "rangee", style: { marginBottom: "14px" } },
      lien("/creer", { class: "btn" }, "Créer une partie"),
      compte.role === "admin" ? lien("/admin", { class: "btn discret" }, "Administration") : null) : null,
    parties.length ? null : h("section", { class: "carte", style: { textAlign: "center" } },
      h("span", { class: "bougie", "aria-hidden": "true" }, h("span", { class: "flamme" })),
      h("h2", { style: { marginTop: 0 } }, "Aucune enquête pour l'instant"),
      h("p", { class: "doux" }, "Ouvrez le lien d'invitation reçu d'un ami, ou saisissez son code ci-dessous.")),
    groupes.map(([titre, filtre]) => {
      const liste = parties.filter(filtre);
      return liste.length ? h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, titre), h("ul", { class: "liste" }, liste.map(ligneDePartie))) : null;
    }),
    rejoindre);
}
