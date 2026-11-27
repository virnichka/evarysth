// Composants communs des écrans (sans dessin : les illustrations viennent du thème).
import { h, vider, ajouter } from "./dom.js";
import { adresse } from "./nav.js";
import { post } from "./api.js";
import { lirePreference, ecrirePreference } from "./session.js";

export const lien = (chemin, attrs, ...enfants) => h("a", { ...attrs, href: adresse(chemin) }, ...enfants);

/** Petite icône de trait (24 × 24), décorative. */
const ICONES = {
  plan: "M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14",
  indices: "M10 4a6 6 0 1 0 0 12a6 6 0 1 0 0-12M15 15l5 5",
  messages: "M4 5h16v11H9l-5 4z",
  role: "M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 7.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M8 17c1.2-2 6.8-2 8 0",
  journal: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6",
  reglages: "M19.2 10.4L21.9 10.7L21.9 13.3L19.2 13.6L18.2 16L19.9 18.1L18.1 19.9L16 18.2L13.6 19.2L13.3 21.9L10.7 21.9L10.4 19.2L8 18.2L5.9 19.9L4.1 18.1L5.8 16L4.8 13.6L2.1 13.3L2.1 10.7L4.8 10.4L5.8 8L4.1 5.9L5.9 4.1L8 5.8L10.4 4.8L10.7 2.1L13.3 2.1L13.6 4.8L16 5.8L18.1 4.1L19.9 5.9L18.2 8zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6",
  retour: "M15 5l-7 7 7 7",
  verrou: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  copier: "M8 8h11v12H8zM5 16V4h11",
  partager: "M12 3v12M7 8l5-5 5 5M5 14v6h14v-6",
  vote: "M4 12l5 5L20 6",
  maison: "M4 11l8-7 8 7v9H4zM10 20v-5h4v5",
};
export function icone(nom, cls = "icone") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", ICONES[nom] || "");
  svg.append(p);
  return svg;
}

export function chargement(texte = "Chargement…") {
  return h("div", { class: "chargement", role: "status" }, h("span", { class: "flamme", "aria-hidden": "true" }), texte);
}

/** Bloc d'erreur pleine page : 501 = « bientôt disponible ». */
export function blocErreur(e, reessayer) {
  if (e?.bientot) {
    return h("section", { class: "bientot carte" },
      h("span", { class: "bougie", "aria-hidden": "true" }, h("span", { class: "flamme" })),
      h("h1", {}, "Bientôt disponible"),
      h("p", {}, "Cette partie du manoir est encore en travaux. Revenez dans quelques jours."),
      h("p", {}, lien("/?demo", { class: "lien" }, "Visiter la démonstration")));
  }
  return h("section", { class: "erreur carte", role: "alert" },
    h("h1", {}, "Un contretemps"),
    h("p", {}, e?.message || "Une erreur est survenue."),
    reessayer ? h("button", { class: "btn", type: "button", onclick: reessayer }, "Réessayer") : null,
    h("p", {}, lien("/", { class: "lien" }, "Retour à l'accueil")));
}

/** Message d'erreur en ligne (formulaires, actions). */
export function texteErreur(e) {
  return e?.bientot ? "Bientôt disponible : cette action n'est pas encore ouverte." : e?.message || "Une erreur est survenue.";
}

let zoneAnnonce;
export function annonce(texte, type = "info") {
  zoneAnnonce ??= document.body.appendChild(h("div", { class: "annonces", "aria-live": "polite" }));
  const el = h("div", { class: ["annonce", type], role: type === "erreur" ? "alert" : "status" }, texte);
  zoneAnnonce.append(el);
  while (zoneAnnonce.children.length > 2) zoneAnnonce.firstElementChild.remove();
  setTimeout(() => el.classList.add("part"), 3800);
  setTimeout(() => el.remove(), 4300);
}

/** Bouton qui appelle une action asynchrone : désactivé pendant l'appel, erreur annoncée. */
export function bouton(libelle, action, attrs = {}) {
  const b = h("button", { type: "button", class: "btn", ...attrs }, libelle);
  b.addEventListener("click", async (e) => {
    if (b.disabled) return;
    b.disabled = true; b.setAttribute("aria-busy", "true");
    try { await action(e); }
    catch (err) { annonce(texteErreur(err), "erreur"); }
    finally { b.disabled = false; b.removeAttribute("aria-busy"); }
  });
  return b;
}

/** Fenêtre modale (élément <dialog> : clavier et Échap gérés par le navigateur). Renvoie { fermer, dialog }. */
export function feuille(titre, contenu, { classe = "" } = {}) {
  const d = h("dialog", { class: ["feuille", classe], "aria-label": titre },
    h("div", { class: "feuille-tete" }, h("h2", {}, titre),
      h("button", { type: "button", class: "fermer", "aria-label": "Fermer", onclick: () => d.close() }, "×")),
    h("div", { class: "feuille-corps" }, contenu));
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  document.body.append(d);
  d.showModal();
  return { dialog: d, fermer: () => d.close() };
}

export function confirmer(titre, texte, libelle = "Confirmer", { danger = false } = {}) {
  return new Promise((ok) => {
    let rep = false;
    const f = feuille(titre, [h("p", {}, texte), h("div", { class: "rangee" },
      h("button", { type: "button", class: "btn discret", onclick: () => f.fermer() }, "Annuler"),
      h("button", { type: "button", class: ["btn", danger && "danger"], onclick: () => { rep = true; f.fermer(); } }, libelle))]);
    f.dialog.addEventListener("close", () => ok(rep));
  });
}

/** En-tête des pages hors partie. */
export function entete(titre, { retour, sousTitre } = {}) {
  return h("header", { class: "entete" },
    retour ? lien(retour, { class: "icone-btn", "aria-label": "Retour" }, icone("retour")) : lien("/", { class: "icone-btn", "aria-label": "Accueil" }, icone("maison")),
    h("div", { class: "entete-titre" }, h("h1", {}, titre), sousTitre ? h("p", { class: "doux" }, sousTitre) : null),
    lien("/reglages", { class: "icone-btn", "aria-label": "Réglages" }, icone("reglages")));
}

const estIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const estInstalle = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

/** Aide iPhone : les alertes web demandent l'ajout à l'écran d'accueil. Affichée une fois la partie rejointe. */
export function aideIphone({ toujours = false } = {}) {
  if (!toujours && (!estIphone() || estInstalle() || lirePreference("aideIphoneVue"))) return null;
  const bloc = h("aside", { class: "aide carte", "aria-label": "Conseil pour iPhone" },
    h("strong", {}, "Sur iPhone, gardez le manoir à portée de main"),
    h("p", {}, "Dans Safari, touchez Partager puis « Sur l'écran d'accueil ». Le jeu s'ouvrira comme une application, et les alertes pourront y arriver quand elles seront proposées."),
    toujours ? null : h("button", { type: "button", class: "btn discret petit", onclick: () => { ecrirePreference("aideIphoneVue", "1"); bloc.remove(); } }, "Compris"));
  return bloc;
}

/** Bandeau de démonstration (uniquement avec ?demo). */
export function barreDemo(actif) {
  let b = document.getElementById("barre-demo");
  if (!actif) { b?.remove(); return; }
  if (!b) {
    b = h("div", { id: "barre-demo", class: "barre-demo" });
    document.body.prepend(b);
  }
  const enPartie = /^\/partie\/[^/]+\/(?!attente)/.test(location.pathname);
  ajouter(vider(b), [h("span", {}, "Démo : données inventées"),
    enPartie ? bouton("Tour suivant", async () => {
      const id = location.pathname.split("/")[2];
      await post(`/api/demo/parties/${id}/avancer`);
      annonce("L'horloge du manoir avance d'un tour.");
      dispatchEvent(new Event("jeu:naviguer"));
    }, { class: "btn petit" }) : null,
    h("a", { href: "/", class: "lien" }, "Quitter")]);
}
