// Connexion sans mot de passe : e-mail → code à 6 chiffres → pseudo (première fois).
import { h, s, vider } from "../dom.js";
import { post, patch, DEMO } from "../api.js";
import { definirCompte, serviceOuvert } from "../session.js";
import { lien, texteErreur } from "../ui.js";
import { LIMITES, NOM_DU_JEU } from "../../commun/contrat.js";

export function blason() {
  return s("svg", { viewBox: "0 0 120 120", "aria-hidden": "true" },
    s("circle", { cx: 60, cy: 60, r: 56, fill: "var(--vin)" }),
    s("circle", { cx: 60, cy: 60, r: 56, fill: "none", stroke: "var(--accent)", "stroke-width": 3 }),
    s("rect", { x: 53, y: 56, width: 14, height: 34, rx: 2, fill: "#f6eedd" }),
    s("rect", { x: 46, y: 88, width: 28, height: 6, rx: 2, fill: "#c9a03e" }),
    s("path", { d: "M60 30c7 9 9 15 9 19a9 9 0 0 1-18 0c0-4 2-10 9-19z", fill: "#f0a33a", class: "flamme" }),
    s("circle", { cx: 80, cy: 76, r: 11, fill: "none", stroke: "var(--accent)", "stroke-width": 4 }),
    s("path", { d: "M88 84l10 10", stroke: "var(--accent)", "stroke-width": 5, "stroke-linecap": "round" }));
}

export async function connexion(ctx) {
  const suite = ctx.requete.get("suite") || "/";
  const sure = suite.startsWith("/") && !suite.startsWith("//") ? suite : "/";
  let email = "";
  const zone = h("div");
  const page = h("main", { class: "page etroite" },
    h("div", { class: "blason" }, blason(), h("h1", {}, NOM_DU_JEU),
      h("p", { class: "doux" }, "Une enquête entre amis, à jouer sur téléphone, à votre rythme : quelques minutes par jour, un coupable à démasquer.")),
    zone,
    h("p", { class: "petit doux", style: { textAlign: "center", marginTop: "24px" } }, lien("/confidentialite", {}, "Confidentialité et mentions")));
  vider(ctx.racine).append(page);

  const formulaire = (titre, champs, libelle, envoyer, apres) => {
    const err = h("p", { class: "erreur-champ", role: "alert", hidden: true });
    const btn = h("button", { class: "btn plein", type: "submit" }, libelle);
    const f = h("form", { class: "carte", novalidate: true }, h("h2", { style: { marginTop: 0 } }, titre), champs, err, btn, apres);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      err.hidden = true; btn.disabled = true;
      try { await envoyer(); }
      catch (x) { err.textContent = texteErreur(x); err.hidden = false; }
      finally { btn.disabled = false; }
    });
    vider(zone).append(f);
    f.querySelector("input")?.focus();
  };

  const etapeEmail = () => {
    const champ = h("input", { type: "email", name: "email", autocomplete: "email", inputmode: "email", required: true, value: email, placeholder: "vous@exemple.fr" });
    formulaire("Se connecter", [h("label", { class: "champ" }, h("span", {}, "Votre adresse e-mail"), champ),
      h("p", { class: "aide-champ" }, "Nous vous envoyons un code à 6 chiffres. Pas de mot de passe.")],
    "Recevoir le code", async () => {
      email = champ.value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Saisissez une adresse e-mail valide.");
      await post("/api/auth/code", { email });
      etapeCode();
    }, !serviceOuvert && !DEMO ? h("p", { class: "aide-champ" }, "Les inscriptions ouvrent bientôt. En attendant : ", lien("/?demo", {}, "visiter la démonstration"), ".") : null);
  };

  const etapeCode = () => {
    const champ = h("input", { class: "code-saisie", name: "code", autocomplete: "one-time-code", inputmode: "numeric", pattern: "[0-9]*", maxlength: LIMITES.codeChiffres, required: true });
    formulaire("Votre code", [
      h("p", {}, "Un code a été envoyé à ", h("strong", {}, email), ". Il est valable ", String(LIMITES.codeValiditeMin), " minutes."),
      h("label", { class: "champ" }, h("span", {}, "Code à 6 chiffres"), champ),
      DEMO ? h("p", { class: "aide-champ" }, "Démonstration : n'importe quel code à 6 chiffres convient.") : null],
    "Valider", async () => {
      const code = champ.value.replace(/\D/g, "");
      if (code.length !== LIMITES.codeChiffres) throw new Error("Le code compte 6 chiffres.");
      const { compte } = await post("/api/auth/verifier", { email, code });
      definirCompte(compte);
      if (!compte.pseudo) etapePseudo(); else ctx.aller(sure, { remplacer: true });
    }, h("div", { class: "rangee", style: { marginTop: "10px" } },
      h("button", { type: "button", class: "lien", onclick: etapeEmail }, "Changer d'adresse"),
      h("button", { type: "button", class: "lien", onclick: async () => { try { await post("/api/auth/code", { email }); champ.focus(); } catch (x) { champ.setCustomValidity(""); alertePetite(zone, texteErreur(x)); } } }, "Renvoyer le code")));
  };

  const etapePseudo = () => {
    const champ = h("input", { name: "pseudo", autocomplete: "nickname", maxlength: LIMITES.pseudoMax, required: true });
    formulaire("Votre pseudo", [h("label", { class: "champ" }, h("span", {}, "Le nom affiché aux autres joueurs"), champ),
      h("p", { class: "aide-champ" }, `Jusqu'à ${LIMITES.pseudoMax} caractères. Vous pourrez le changer dans les réglages.`)],
    "Entrer dans le manoir", async () => {
      const pseudo = champ.value.trim();
      if (!pseudo) throw new Error("Choisissez un pseudo.");
      definirCompte((await patch("/api/moi", { pseudo })).compte);
      ctx.aller(sure, { remplacer: true });
    });
  };

  if (ctx.compte && !ctx.compte.pseudo) etapePseudo();
  else if (ctx.compte) return ctx.aller(sure, { remplacer: true });
  else etapeEmail();
}

function alertePetite(zone, texte) {
  const p = zone.querySelector(".erreur-champ");
  if (p) { p.textContent = texte; p.hidden = false; }
}
