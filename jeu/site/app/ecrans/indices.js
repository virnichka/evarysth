// Carnet d'indices : chaque indice se déplie ; on peut le montrer (on le garde) ou le donner (on le perd).
import { h } from "../dom.js";
import { post } from "../api.js";
import { lien, bouton, annonce, feuille, confirmer } from "../ui.js";
import { chargerPartie, cadre, memoriserVue, distribution, surveiller } from "./partie.js";

const ORIGINES = { depart: "Depuis le début", fouille: "Trouvé en fouillant", don: "Reçu", montre: "Montré", evenement: "Appris", interrogatoire: "Appris en interrogeant" };

export async function indices(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const id = ctx.params.id;

  const rendre = (vue) => {
    const corps = cadre(ctx, vue, { onglet: "indices", titre: "Indices" });
    const joueurs = [...distribution(vue).values()].filter((p) => p.joueur && p.joueur.compteId !== vue.moi.compteId);
    const parTour = [...(vue.indices || [])].sort((a, b) => (b.tour || 0) - (a.tour || 0));

    const echanger = (indice, donner) => {
      const f = feuille(donner ? `Donner « ${indice.nom} »` : `Montrer « ${indice.nom} »`, [
        h("p", {}, donner ? "Vous le perdez : il passe dans le carnet de l'autre joueur." : "Vous le gardez : l'autre joueur en reçoit une copie."),
        joueurs.length ? h("ul", { class: "liste" }, joueurs.map((p) => h("li", {}, bouton(`${p.joueur.pseudo} (${p.nom})`, async () => {
          if (donner && !(await confirmer("Donner cet indice ?", `« ${indice.nom} » quittera votre carnet.`, "Donner"))) return;
          const r = await post(`/api/parties/${id}/indices/${encodeURIComponent(indice.id)}/${donner ? "donner" : "montrer"}`, { a: p.joueur.compteId });
          memoriserVue(r.vue);
          f.fermer();
          annonce(donner ? `Indice donné à ${p.joueur.pseudo}.` : `Indice montré à ${p.joueur.pseudo}.`);
          rendre(r.vue);
        }, { class: "btn discret plein" })))) : h("p", { class: "doux" }, "Aucun autre joueur dans la partie.")]);
    };

    corps.append(h("h2", { style: { marginTop: 0 } }, `Votre carnet (${parTour.length})`),
      parTour.length ? parTour.map((i, k) => h("details", { class: "indice carte", style: { padding: 0 }, open: k === 0 },
        h("summary", {}, h("span", { style: { flex: 1 } }, h("span", { class: "origine", style: { display: "block" } }, `${ORIGINES[i.origine] || "Indice"}${i.tour ? ` · tour ${i.tour}` : ""}${i.de?.pseudo ? ` · de ${i.de.pseudo}` : ""}`), h("b", {}, i.nom))),
        h("div", { class: "indice-corps" }, h("p", { class: "recit" }, i.texte),
          vue.partie.phase !== "revelation" ? h("div", { class: "rangee" },
            h("button", { type: "button", class: "btn discret petit", onclick: () => echanger(i, false) }, "Montrer à…"),
            h("button", { type: "button", class: "btn discret petit", onclick: () => echanger(i, true) }, "Donner à…")) : null)))
        : h("p", { class: "carte doux" }, "Aucun indice pour l'instant. Fouillez les pièces du ", lien(`/partie/${id}/plan`, {}, "plan"), "."),
      h("p", { class: "doux petit" }, "Montrez un indice à un personnage pendant un interrogatoire pour observer sa réaction."));
  };
  rendre(d.vue);
  surveiller(ctx, rendre);
}
