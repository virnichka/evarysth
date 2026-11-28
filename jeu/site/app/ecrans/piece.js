// Vue de la pièce où se trouve le joueur : éléments touchables, fouille à la lampe, indice qui se déplie.
import { h, vider, mouvementReduit } from "../dom.js";
import { post } from "../api.js";
import { lien, annonce, texteErreur, icone } from "../ui.js";
import { illustrer } from "../../decors/index.js";
import { chargerPartie, cadre, memoriserVue, distribution, autresPresents } from "./partie.js";

export function carteIndice(indice, { deplie = false } = {}) {
  return h("article", { class: ["parchemin", "resultat", deplie && "indice-deplie"], role: "status" },
    h("p", { class: "origine petit", style: { margin: "0 0 4px", letterSpacing: ".08em", textTransform: "uppercase", opacity: ".7" } }, "Nouvel indice"),
    h("h3", {}, indice.nom), h("p", { class: "recit", style: { margin: 0 } }, indice.texte));
}

export async function piece(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const { theme } = d;
  const id = ctx.params.id;

  const rendre = (vue, { trouves = [], texte, choisi } = {}) => {
    const lieu = illustrer(vue.plan.lieux.find((l) => l.id === vue.moi.lieu), vue.plan.scenario);
    const site = (vue.plan.sites?.length || 0) > 1 ? vue.plan.sites.find((x) => x.id === lieu?.site)?.nom : null;
    const corps = cadre(ctx, vue, { onglet: "plan", titre: site && lieu ? `${lieu.nom} · ${site}` : lieu?.nom });
    const n = vue.moi.actionsRestantes;
    const enJeu = vue.partie.phase === "jeu";
    const panneau = h("div", { "aria-live": "polite" });
    let lampe = null;
    const { scene, lampe: allumer } = theme.scenePiece(lieu, { ambiance: theme.ambiance(vue.partie), surElement: (e) => choisir(e) });
    lampe = allumer;

    const choisir = (e) => {
      for (const b of scene.querySelectorAll(".zone-element")) b.setAttribute("aria-pressed", String(b.dataset.element === e.id));
      vider(panneau).append(h("section", { class: "carte" },
        h("h3", {}, e.nom),
        e.fouille ? h("p", { class: "doux", style: { margin: 0 } }, "Vous avez déjà fouillé ici.")
          : !enJeu ? h("p", { class: "doux", style: { margin: 0 } }, "Le temps de l'enquête est passé.")
            : n < 1 ? h("p", { class: "doux", style: { margin: 0 } }, "Plus d'action ce tour-ci.")
              : h("button", { type: "button", class: "btn plein", onclick: (ev) => fouiller(e, ev.currentTarget) }, icone("indices"), "Fouiller (1 action)")));
    };

    const fouiller = async (e, btn) => {
      btn.disabled = true;
      const eteindre = lampe(e.zone);
      const attendre = new Promise((r) => setTimeout(r, mouvementReduit() ? 0 : 1300));
      try {
        const [r] = await Promise.all([post(`/api/parties/${id}/actions`, { type: "fouiller", element: e.id }), attendre]);
        memoriserVue(r.vue);
        eteindre();
        const trouves = r.resultat?.indices || (r.resultat?.indice ? [r.resultat.indice] : []);
        rendre(r.vue, { trouves, texte: r.resultat?.texte, choisi: e.id });
        if (trouves.length) annonce(trouves.length > 1 ? `${trouves.length} indices trouvés.` : `Indice trouvé : ${trouves[0].nom}`);
      } catch (x) { eteindre(); btn.disabled = false; annonce(texteErreur(x), "erreur"); }
    };

    const dist = distribution(vue);
    const presents = autresPresents(vue).filter((p) => p.lieu === vue.moi.lieu);
    corps.append(
      h("div", { class: "piece-entete" }, lien(`/partie/${id}/plan`, { class: "btn discret petit" }, icone("retour"), "Plan"),
        h("span", { class: "doux petit" }, lieu?.elements?.length ? "Touchez un meuble pour le fouiller." : "")),
      scene,
      trouves.length ? trouves.map((i) => carteIndice(i, { deplie: true })) : texte ? h("p", { class: "carte resultat recit", role: "status" }, texte) : null,
      panneau,
      presents.length ? h("section", { class: "carte" }, h("h3", {}, "Ici avec vous"),
        h("ul", { class: "presents" }, presents.map((p) => h("li", {}, theme.portrait(dist.get(p.id) || p, { taille: 40 }),
          h("div", { class: "qui" }, h("b", {}, p.nom), h("span", {}, p.joueur ? `joué par ${p.joueur.pseudo}` : "personnage de l'IA")),
          lien(p.joueur ? `/partie/${id}/messages/${encodeURIComponent(p.joueur.compteId)}` : `/partie/${id}/plan`, { class: "btn discret petit" }, p.joueur ? "Écrire" : "Interroger depuis le plan"))))) : null);
    const e = choisi && lieu?.elements?.find((x) => x.id === choisi);
    if (e && !trouves.length && !texte) choisir(e);
  };
  rendre(d.vue);
}
