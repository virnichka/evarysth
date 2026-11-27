// Identité du joueur dans l'histoire (scénarios à `fiche.identites`) : prénom, nom facultatif, genre.
import { h } from "../dom.js";
import { feuille } from "../ui.js";
import { LIMITES } from "../../commun/contrat.js";

/** « Paul Martin » (ou « Paul » sans nom de famille). */
export const nomComplet = (i) => (i ? [i.prenom, i.nom].filter(Boolean).join(" ") : "");

/**
 * Feuille de saisie. `envoyer(identite)` enregistre (lève une erreur affichée dans la feuille) ;
 * résout l'identité enregistrée, ou `null` si le joueur ferme la feuille.
 */
export function demanderIdentite({ initiale = null, titre = "Votre personnage dans l'histoire", envoyer }) {
  return new Promise((resoudre) => {
    let fini = false;
    const prenom = h("input", { name: "prenom", autocomplete: "given-name", required: true, maxlength: LIMITES.prenomMax, value: initiale?.prenom || "" });
    const nom = h("input", { name: "nom", autocomplete: "family-name", maxlength: LIMITES.nomFamilleMax, value: initiale?.nom || "" });
    const genre = (v, libelle) => h("label", {}, h("input", { type: "radio", name: "genre", value: v, checked: initiale?.genre === v }), h("span", {}, libelle));
    const err = h("p", { class: "erreur-champ", role: "alert", hidden: true });
    const btn = h("button", { type: "submit", class: "btn plein" }, "Enregistrer");
    const form = h("form", { novalidate: true },
      h("p", {}, "Dans cette enquête, vous jouez sous votre propre nom : les autres joueurs et les personnages vous appelleront ainsi, et il apparaîtra dans les indices et les récits."),
      h("label", { class: "champ" }, h("span", {}, "Prénom"), prenom),
      h("label", { class: "champ" }, h("span", {}, "Nom de famille (facultatif)"), nom),
      h("fieldset", {}, h("legend", {}, "Dans l'histoire, on parle de vous au…"), h("div", { class: "choix" }, genre("m", "Masculin"), genre("f", "Féminin"))),
      err, btn);
    const { dialog, fermer } = feuille(titre, form);
    dialog.addEventListener("close", () => { if (!fini) resoudre(null); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      err.hidden = true;
      const identite = { prenom: prenom.value.trim(), nom: nom.value.trim(), genre: form.genre.value };
      if (!identite.prenom) { err.textContent = "Indiquez votre prénom."; err.hidden = false; return; }
      if (!identite.genre) { err.textContent = "Choisissez masculin ou féminin."; err.hidden = false; return; }
      btn.disabled = true;
      try {
        const r = await envoyer(identite);
        fini = true;
        fermer();
        resoudre(r?.identite || identite);
      } catch (x) { err.textContent = x.message; err.hidden = false; }
      finally { btn.disabled = false; }
    });
    prenom.focus();
  });
}
