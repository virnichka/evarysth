// Mon rôle secret : personnage, ce que je sais, objectif, action spéciale ; les autres joueurs.
import { h } from "../dom.js";
import { post } from "../api.js";
import { bouton, annonce, feuille } from "../ui.js";
import { chargerPartie, cadre, memoriserVue, distribution } from "./partie.js";

export async function role(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const { theme } = d;
  const id = ctx.params.id;

  const rendre = (vue) => {
    const corps = cadre(ctx, vue, { onglet: "role", titre: "Mon rôle" });
    const p = vue.moi.personnage || {};
    const dist = distribution(vue);
    const sp = p.actionSpeciale;
    const spNom = typeof sp === "string" ? sp : sp?.nom;
    const autres = [...dist.values()].filter((x) => x.id !== p.id);
    const restants = sp?.usagesRestants ?? (sp?.utilisee ? 0 : 1);
    const lancerSpecial = () => {
      const ici = vue.moi.lieu;
      const lieux = vue.plan.lieux.map((l) => [l.id, l.nom]);
      const personnes = autres.map((x) => [x.id, x.nom]);
      const choix = (v, libelle) => h("li", {}, bouton(libelle, async () => {
        const r = await post(`/api/parties/${id}/actions`, { type: "special", cible: v });
        memoriserVue(r.vue);
        f.fermer();
        rendre(r.vue);
        feuille(spNom, h("p", { class: "recit" }, r.resultat?.texte || "C'est fait."));
      }, { class: "btn discret plein" }));
      const f = feuille(spNom, [h("p", {}, sp?.description || sp?.aide || ""), h("p", { class: "doux petit" }, "Coûte 1 action. Choisissez sur quoi l'utiliser :"),
        h("ul", { class: "liste" }, choix(null, "Sans cible particulière")),
        h("h3", { style: { marginTop: "12px" } }, "Une pièce"), h("ul", { class: "liste" }, lieux.map(([v, n]) => choix(v, v === ici ? `${n} (ici)` : n))),
        h("h3", { style: { marginTop: "12px" } }, "Un personnage"), h("ul", { class: "liste" }, personnes.map(([v, n]) => choix(v, n)))]);
    };
    corps.append(
      h("article", { class: "carte role-carte" },
        h("p", { class: "secret" }, "Secret · ne montrez pas votre écran"),
        h("div", { class: "interlocuteur" }, theme.portrait(dist.get(p.id) || p, { taille: 80, etiquette: `Portrait de ${p.nom}` }),
          h("div", {}, h("h2", { style: { margin: 0 } }, p.nom), h("p", { class: "doux", style: { margin: 0 } }, p.presentation))),
        p.role === "coupable" ? h("p", { class: "bandeau", style: { marginTop: "12px" } }, (vue.vote?.crimes?.length ?? 1) > 1 && p.coupableDe?.length
          ? `C'est vous qui êtes derrière : ${p.coupableDe.map((c) => c.nom).join(" et ")}. Brouillez les pistes sans vous trahir.`
          : "C'est vous qui avez fait le coup. Brouillez les pistes sans vous trahir.") : null,
        p.sait?.length ? [h("h3", { style: { marginTop: "14px" } }, "Ce que vous savez"), h("ul", {}, p.sait.map((x) => h("li", { class: "recit" }, x)))] : null,
        p.objectifSecret ? [h("h3", {}, "Votre objectif secret"), h("p", { class: "recit" }, p.objectifSecret)] : null,
        spNom ? [h("h3", {}, "Action spéciale"), h("p", {}, h("b", {}, spNom), sp?.description || sp?.aide ? ` — ${sp.description || sp.aide}` : ""),
          vue.partie.phase === "jeu" ? h("button", { type: "button", class: "btn discret", disabled: restants < 1 || vue.moi.actionsRestantes < 1, onclick: lancerSpecial },
            restants < 1 ? "Déjà utilisée" : `Utiliser (1 action${restants > 1 ? ` · encore ${restants} fois` : ""})`) : null] : null),
      h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, "Les autres personnages"),
        h("ul", { class: "presents" }, autres.map((x) => h("li", {}, theme.portrait(x, { taille: 40 }),
          h("div", { class: "qui" }, h("b", {}, x.nom), h("span", {}, x.joueur ? `joué par ${x.joueur.pseudo}` : "joué par l'IA"), x.presentation ? h("span", { style: { display: "block" } }, x.presentation) : null))))));
  };
  rendre(d.vue);
}
