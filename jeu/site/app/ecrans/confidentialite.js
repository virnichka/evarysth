// Confidentialité et mentions propres au jeu.
import { h, vider } from "../dom.js";
import { entete, lien } from "../ui.js";

export function confidentialite(ctx) {
  const section = (titre, ...p) => h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, titre), p);
  vider(ctx.racine).append(entete("Confidentialité et mentions", { retour: ctx.compte ? "/reglages" : "/" }), h("main", { class: "page" },
    section("Éditeur", h("p", {}, "Le jeu « Evarysth — Enquêtes » (jeu.evarysth.fr) est édité par Evarysth. Il est hébergé par Cloudflare (pages, serveur et base de données)."),
      h("p", {}, "Contact : depuis le site evarysth.fr. Le jeu est privé, entre amis, et n'est pas indexé par les moteurs de recherche.")),
    section("Données conservées",
      h("ul", {},
        h("li", {}, h("strong", {}, "Adresse e-mail"), " : pour vous envoyer le code de connexion et, si vous le souhaitez, le récit de chaque tour."),
        h("li", {}, h("strong", {}, "Pseudo"), " : affiché aux autres joueurs de vos parties."),
        h("li", {}, h("strong", {}, "Messages de partie"), " : vos actions, vos questions aux personnages, vos messages privés et votre vote, le temps de la partie.")),
      h("p", {}, "Aucune publicité, aucun traceur, aucun cookie autre que celui de la session (valable 90 jours). Vos messages privés ne sont lus ni par l'hôte ni par l'IA ; la révélation indique seulement qui a parlé à qui.")),
    section("Intelligence artificielle",
      h("p", {}, "Les personnages non joués, les récits et l'appréciation des votes sont écrits par une IA. Elle reçoit le texte de vos questions et de vos justifications, jamais votre adresse e-mail.")),
    section("Conservation et suppression",
      h("p", {}, "Les données d'une partie sont conservées tant que la partie reste visible dans votre accueil. Votre compte est conservé jusqu'à sa suppression."),
      h("p", {}, "Vous pouvez supprimer votre compte à tout moment depuis les ", ctx.compte ? lien("/reglages", {}, "réglages") : "réglages", " : compte, sessions et participations sont effacés immédiatement. Chaque e-mail contient aussi un lien de désinscription."))));
}
