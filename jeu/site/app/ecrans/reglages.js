// Réglages : pseudo, affichage (clair/sombre), alertes, déconnexion, suppression du compte.
import { h, vider } from "../dom.js";
import { post, patch, del } from "../api.js";
import { definirCompte, choisirAffichage, affichageActuel } from "../session.js";
import { entete, bouton, annonce, lien, aideIphone, feuille } from "../ui.js";
import { LIMITES } from "../../commun/contrat.js";

export function reglages(ctx) {
  const c = ctx.compte;
  const pseudo = h("input", { name: "pseudo", value: c.pseudo || "", maxlength: LIMITES.pseudoMax, required: true, autocomplete: "nickname" });
  const formPseudo = h("form", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, "Profil"),
    h("p", { class: "doux" }, c.email ? `Connecté avec ${c.email}` : null),
    h("label", { class: "champ" }, h("span", {}, "Pseudo"), pseudo),
    h("button", { class: "btn discret", type: "submit" }, "Enregistrer"));
  formPseudo.addEventListener("submit", async (e) => {
    e.preventDefault();
    try { definirCompte((await patch("/api/moi", { pseudo: pseudo.value.trim() })).compte); annonce("Pseudo enregistré."); }
    catch (x) { annonce(x.message, "erreur"); }
  });

  const affichage = affichageActuel();
  const choixAffichage = h("fieldset", {}, h("legend", {}, "Affichage"), h("div", { class: "choix" },
    [["auto", "Comme le téléphone"], ["clair", "Clair (jour)"], ["sombre", "Sombre (bougie)"]].map(([v, t]) => h("label", {},
      h("input", { type: "radio", name: "affichage", value: v, checked: v === affichage, onchange: () => choisirAffichage(v).catch((x) => annonce(x.message, "erreur")) }),
      h("span", {}, t)))));

  const reg = c.reglages || {};
  const interrupteur = (cle, texte, aide, defaut) => {
    const caseC = h("input", { type: "checkbox", checked: reg[cle] ?? defaut });
    caseC.addEventListener("change", async () => {
      try { definirCompte((await patch("/api/moi", { reglages: { ...ctx.compte.reglages, [cle]: caseC.checked } })).compte); annonce("Réglage enregistré."); }
      catch (x) { caseC.checked = !caseC.checked; annonce(x.message, "erreur"); }
    });
    return h("label", { class: "interrupteur" }, h("span", {}, h("b", {}, texte), aide ? h("span", { class: "doux petit", style: { display: "block" } }, aide) : null), caseC);
  };

  vider(ctx.racine).append(entete("Réglages", { retour: "/" }), h("main", { class: "page" },
    formPseudo,
    h("section", { class: "carte" }, choixAffichage),
    h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, "Alertes"),
      interrupteur("emailRecit", "Récit du tour par e-mail", "Au plus un e-mail par jour et par partie ; chaque e-mail contient un lien de désinscription.", true),
      h("p", { class: "doux petit", style: { marginTop: "8px" } }, "Les notifications sur le téléphone arriveront plus tard."),
      aideIphone({ toujours: true })),
    h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, "Compte"),
      h("div", { class: "rangee" },
        bouton("Se déconnecter", async () => {
          await post("/api/auth/deconnexion");
          definirCompte(null);
          ctx.aller("/", { remplacer: true });
        }, { class: "btn discret" }),
        h("button", { type: "button", class: "btn danger", onclick: () => supprimer(ctx) }, "Supprimer mon compte")),
      h("p", { class: "petit", style: { marginTop: "12px" } }, lien("/confidentialite", {}, "Confidentialité et mentions")))));
}

function supprimer(ctx) {
  const saisie = h("input", { autocomplete: "off", "aria-describedby": "aide-suppr" });
  const btn = h("button", { type: "button", class: "btn danger plein", disabled: true }, "Supprimer définitivement");
  saisie.addEventListener("input", () => { btn.disabled = saisie.value.trim().toUpperCase() !== "SUPPRIMER"; });
  const f = feuille("Supprimer mon compte", [
    h("p", {}, "Votre compte, vos sessions et vos participations seront effacés. Cette action est définitive."),
    h("label", { class: "champ" }, h("span", { id: "aide-suppr" }, "Tapez SUPPRIMER pour confirmer"), saisie), btn]);
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try { await del("/api/moi"); definirCompte(null); f.fermer(); annonce("Compte supprimé. Au revoir !"); ctx.aller("/", { remplacer: true }); }
    catch (x) { annonce(x.message, "erreur"); btn.disabled = false; }
  });
  saisie.focus();
}
