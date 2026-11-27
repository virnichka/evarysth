// Plan du manoir : pièces, pions, déplacements ; carte « ici » avec les personnes présentes.
import { h, quand } from "../dom.js";
import { post } from "../api.js";
import { lien, bouton, annonce, feuille } from "../ui.js";
import { chargerPartie, cadre, distribution, memoriserVue, surveiller, autresPresents } from "./partie.js";

export function pionsDe(vue) {
  const dist = distribution(vue);
  const moi = vue.moi?.personnage;
  const pions = autresPresents(vue).map((p) => ({ ...dist.get(p.id), ...p, portrait: dist.get(p.id)?.portrait }));
  if (moi) pions.push({ ...dist.get(moi.id), id: moi.id, nom: moi.nom, lieu: vue.moi.lieu, joueur: { compteId: vue.moi.compteId, pseudo: vue.moi.pseudo }, moi: true });
  return pions;
}

export async function plan(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const { theme } = d;
  const id = ctx.params.id;

  const deplacer = async (l) => {
    const { vue, resultat } = await post(`/api/parties/${id}/actions`, { type: "deplacer", lieu: l.id });
    memoriserVue(vue);
    rendre(vue);
    annonce(resultat?.texte || `Vous voici : ${l.nom}.`);
  };

  const proposer = (vue, l) => {
    const ici = vue.moi.lieu;
    if (l.id === ici) return ctx.aller(`/partie/${id}/piece`);
    const n = vue.moi.actionsRestantes;
    const enJeu = vue.partie.phase === "jeu";
    const f = feuille(l.nom, [
      h("p", {}, l.verrouille ? "La porte est fermée à clé. Il faudra trouver de quoi l'ouvrir." : l.explore ? "Vous connaissez déjà cette pièce." : "Vous n'y êtes jamais entré : la pièce est encore dans l'ombre."),
      !enJeu ? h("p", { class: "doux" }, "Le temps de l'enquête est passé.") : n < 1 ? h("p", { class: "doux" }, "Plus d'action ce tour-ci.") : null,
      h("div", { class: "rangee" },
        h("button", { type: "button", class: "btn discret", onclick: () => f.fermer() }, "Rester ici"),
        bouton(l.verrouille ? "Essayer la porte (1 action)" : "Y aller (1 action)", async () => { await deplacer(l); f.fermer(); }, { disabled: !enJeu || n < 1 }))]);
  };

  const rendre = (vue) => {
    const corps = cadre(ctx, vue, { onglet: "plan", large: true });
    const ici = vue.plan.lieux.find((l) => l.id === vue.moi.lieu);
    const presents = autresPresents(vue).filter((p) => p.lieu === vue.moi.lieu);
    const dist = distribution(vue);
    const n = vue.moi.actionsRestantes;
    const enJeu = vue.partie.phase === "jeu";
    const it = vue.moi.interrogatoire;
    const voisins = vue.plan.lieux.filter((l) => l.id !== ici?.id);

    corps.append(
      h("div", { class: "plan-cadre" },
        theme.dessinerPlan(vue.plan, { pions: pionsDe(vue), ici: vue.moi.lieu, ambiance: theme.ambiance(vue.partie), surLieu: (l) => proposer(vue, l), cle: `plan-${id}`, etiquette: `Plan du manoir. Vous êtes : ${ici?.nom || "?"}.` }),
        h("div", { class: "legende", "aria-hidden": "true" },
          h("span", {}, h("i", { style: { background: "var(--accent)", boxShadow: "0 0 0 2px #ffd28a" } }), "Vous"),
          h("span", {}, h("i", { style: { background: "var(--vert)" } }), "Autres joueurs"),
          h("span", {}, h("i", { style: { background: "var(--pion-pnj)", border: "3px solid var(--doux)" } }), "Personnages de l'IA"),
          h("span", {}, "? pièce inexplorée"))),
      h("section", { class: "carte ici-carte", "aria-labelledby": "titre-ici" },
        h("div", { class: "entre" }, h("h2", { id: "titre-ici" }, ici ? `Vous êtes : ${ici.nom}` : "Où êtes-vous ?"),
          lien(`/partie/${id}/piece`, { class: "btn petit" }, "Entrer et fouiller")),
        presents.length ? h("ul", { class: "presents" }, presents.map((p) => {
          const c = dist.get(p.id) || p;
          return h("li", {}, theme.portrait(c, { taille: 44 }),
            h("div", { class: "qui" }, h("b", {}, p.nom), h("span", {}, p.joueur ? `joué par ${p.joueur.pseudo}` : "personnage joué par l'IA")),
            p.joueur ? lien(`/partie/${id}/messages/${encodeURIComponent(p.joueur.compteId)}`, { class: "btn discret petit" }, "Écrire")
              : it?.personnage === p.id ? lien(`/partie/${id}/interrogatoire/${p.id}`, { class: "btn petit" }, "Reprendre")
                : bouton("Interroger", async () => {
                  const r = await post(`/api/parties/${id}/actions`, { type: "interroger", personnage: p.id });
                  memoriserVue(r.vue);
                  sessionStorage.setItem(`jeu.accueil.${id}.${p.id}`, r.resultat?.texte || "");
                  ctx.aller(`/partie/${id}/interrogatoire/${p.id}`);
                }, { class: "btn petit", disabled: !enJeu || n < 1, "aria-label": `Interroger ${p.nom} (1 action)` }));
        })) : h("p", { class: "doux" }, "Personne d'autre ici pour l'instant."),
        enJeu && n < 1 ? h("div", { class: "fin-tour carte plate", style: { marginTop: "12px", background: "var(--carte-2)" } },
          h("p", { style: { margin: 0 } }, `Plus d'action ce tour-ci. L'histoire avance ${vue.partie.prochainTourLe ? quand(vue.partie.prochainTourLe) : vue.partie.rythme === "hote" ? "quand l'hôte lance la suite" : "bientôt"} ; les messages restent gratuits.`)) : null,
        enJeu ? h("details", { style: { marginTop: "12px" } }, h("summary", { style: { cursor: "pointer", minHeight: "36px" } }, "Aller dans une autre pièce"),
          h("ul", { class: "liste" }, voisins.map((l) => h("li", {}, h("button", { type: "button", class: "ligne lien", style: { width: "100%", textDecoration: "none" }, onclick: () => proposer(vue, l) },
            h("span", { class: "ligne-texte" }, h("b", {}, l.nom), h("span", {}, l.verrouille ? "Fermée à clé" : l.explore ? "Explorée" : "Inexplorée"))))))) : null));
  };
  rendre(d.vue);
  surveiller(ctx, rendre);
}
