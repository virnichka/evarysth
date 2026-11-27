// Plan du site affiché (flèches ‹ ›, boutons des sites, glissement, touches ← →) : pièces, pions, déplacements ;
// carte « ici » avec les personnes présentes.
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

/** Sites de la vue avec leurs salles et la taille de leur plan (à défaut : l'encombrement des salles). */
export function sitesDeVue(vue) {
  const lieux = vue.plan.lieux;
  const sites = vue.plan.sites?.length ? vue.plan.sites : [{ id: "principal", nom: null, l: vue.plan.l, h: vue.plan.h, entree: lieux[0]?.id }];
  return sites.map((x) => {
    const salles = lieux.filter((l) => (vue.plan.sites?.length ? l.site === x.id : true));
    const l = x.l ?? Math.max(1, ...salles.map((y) => (y.plan ? y.plan.x + y.plan.l : 0)));
    const hh = x.h ?? Math.max(1, ...salles.map((y) => (y.plan ? y.plan.y + y.plan.h : 0)));
    return { ...x, l, h: hh, lieux: salles };
  });
}

export async function plan(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const { theme } = d;
  const id = ctx.params.id;
  let siteVu = null; // site affiché (au départ et après chaque changement de site : celui du joueur)
  let siteDuJoueur = null;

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
    const sites = sitesDeVue(vue);
    const sa = sites.find((x) => x.lieux.some((y) => y.id === l.id));
    const ailleurs = sites.length > 1 && sa && !sa.lieux.some((y) => y.id === ici);
    const f = feuille(ailleurs ? `${l.nom} · ${sa.nom}` : l.nom, [
      ailleurs ? h("p", {}, sa.entree && sa.entree !== l.id
        ? `Vous changez de lieu : vous arrivez par « ${sa.lieux.find((y) => y.id === sa.entree)?.nom} », puis vous gagnez cette pièce.`
        : "Vous changez de lieu : vous arrivez par cette pièce.") : null,
      h("p", {}, l.verrouille ? "La porte est fermée à clé. Il faudra trouver de quoi l'ouvrir." : l.explore ? "Vous connaissez déjà cette pièce." : "Vous n'y êtes jamais entré : la pièce est encore dans l'ombre."),
      !enJeu ? h("p", { class: "doux" }, "Le temps de l'enquête est passé.") : n < 1 ? h("p", { class: "doux" }, "Plus d'action ce tour-ci.") : null,
      h("div", { class: "rangee" },
        h("button", { type: "button", class: "btn discret", onclick: () => f.fermer() }, "Rester ici"),
        bouton(l.verrouille ? "Essayer la porte (1 action)" : "Y aller (1 action)", async () => { await deplacer(l); f.fermer(); }, { disabled: !enJeu || n < 1 }))]);
  };

  const navigation = (vue, sites, vu) => {
    if (sites.length < 2) return null;
    const i = sites.indexOf(vu);
    const presentsDe = (x) => pionsDe(vue).filter((p) => x.lieux.some((l) => l.id === p.lieu)).length;
    const aller = (k, focus) => {
      siteVu = sites[(k + sites.length) % sites.length].id;
      rendre(vue);
      document.querySelector(`[data-focus="${focus}"]`)?.focus();
    };
    const prec = sites[(i - 1 + sites.length) % sites.length], suiv = sites[(i + 1) % sites.length];
    const n = presentsDe(vu);
    return h("nav", { class: "sites", "aria-label": "Lieux de l'enquête",
      onkeydown: (e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); aller(i - 1, e.target.dataset?.focus?.startsWith("site-") ? `site-${prec.id}` : "precedent"); }
        if (e.key === "ArrowRight") { e.preventDefault(); aller(i + 1, e.target.dataset?.focus?.startsWith("site-") ? `site-${suiv.id}` : "suivant"); }
      } },
      h("div", { class: "sites-tete" },
        h("button", { type: "button", class: "icone-btn site-fleche", "data-focus": "precedent", "aria-label": `Lieu précédent : ${prec.nom}`, onclick: () => aller(i - 1, "precedent") }, "‹"),
        h("div", { class: "site-titre", "aria-live": "polite" },
          h("h2", { id: "titre-site" }, vu.nom),
          h("span", { class: "doux petit" }, vu.id === siteDuJoueur ? "Vous êtes ici" : `Lieu ${i + 1} sur ${sites.length}${n ? ` · ${n} personne${n > 1 ? "s" : ""} en vue` : ""}`)),
        h("button", { type: "button", class: "icone-btn site-fleche", "data-focus": "suivant", "aria-label": `Lieu suivant : ${suiv.nom}`, onclick: () => aller(i + 1, "suivant") }, "›")),
      h("ul", { class: "sites-liste" }, sites.map((x, k) => h("li", {},
        h("button", { type: "button", class: ["site-puce", x.id === siteDuJoueur && "ici"], "data-focus": `site-${x.id}`, "aria-current": x === vu ? "true" : null,
          "aria-label": `${x.nom}${x.id === siteDuJoueur ? ", vous êtes ici" : ""}`, onclick: () => aller(k, `site-${x.id}`) }, x.nom)))));
  };

  const rendre = (vue) => {
    const corps = cadre(ctx, vue, { onglet: "plan", large: true });
    const ici = vue.plan.lieux.find((l) => l.id === vue.moi.lieu);
    const sites = sitesDeVue(vue);
    const monSite = sites.find((x) => x.lieux.some((l) => l.id === vue.moi.lieu)) || sites[0];
    if (siteDuJoueur !== monSite.id) { siteDuJoueur = monSite.id; siteVu = monSite.id; }
    const vu = sites.find((x) => x.id === siteVu) || monSite;
    const planVu = { ...vue.plan, l: vu.l, h: vu.h, lieux: vu.lieux };
    const presents = autresPresents(vue).filter((p) => p.lieu === vue.moi.lieu);
    const dist = distribution(vue);
    const n = vue.moi.actionsRestantes;
    const enJeu = vue.partie.phase === "jeu";
    const it = vue.moi.interrogatoire;
    const voisins = vue.plan.lieux.filter((l) => l.id !== ici?.id);
    const nomSite = (l) => (sites.length > 1 ? sites.find((x) => x.lieux.includes(l))?.nom : null);
    let depuis = null;
    const glisser = {
      ontouchstart: (e) => { depuis = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; },
      ontouchend: (e) => {
        if (!depuis || sites.length < 2) return;
        const dx = e.changedTouches[0].clientX - depuis.x, dy = e.changedTouches[0].clientY - depuis.y;
        depuis = null;
        if (Math.abs(dx) > 60 && Math.abs(dy) < 40) document.querySelector(`[data-focus="${dx < 0 ? "suivant" : "precedent"}"]`)?.click();
      },
    };

    corps.append(
      h("div", { class: "plan-cadre" },
        navigation(vue, sites, vu),
        h("div", glisser, theme.dessinerPlan(planVu, { pions: pionsDe(vue), ici: vue.moi.lieu, ambiance: theme.ambiance(vue.partie), surLieu: (l) => proposer(vue, l), cle: `plan-${id}-${vu.id}`,
          etiquette: `Plan${vu.nom ? ` : ${vu.nom}` : ""}. ${vu === monSite ? `Vous êtes : ${ici?.nom || "?"}.` : `Vous êtes ailleurs : ${ici?.nom || "?"}${monSite.nom ? `, ${monSite.nom}` : ""}.`}` })),
        h("div", { class: "legende", "aria-hidden": "true" },
          h("span", {}, h("i", { style: { background: "var(--accent)", boxShadow: "0 0 0 2px #ffd28a" } }), "Vous"),
          h("span", {}, h("i", { style: { background: "var(--vert)" } }), "Autres joueurs"),
          h("span", {}, h("i", { style: { background: "var(--pion-pnj)", border: "3px solid var(--doux)" } }), "Personnages de l'IA"),
          h("span", {}, "? pièce inexplorée"))),
      h("section", { class: "carte ici-carte", "aria-labelledby": "titre-ici" },
        h("div", { class: "entre" }, h("div", {}, h("h2", { id: "titre-ici" }, ici ? `Vous êtes : ${ici.nom}` : "Où êtes-vous ?"), sites.length > 1 && monSite.nom ? h("span", { class: "doux petit" }, monSite.nom) : null),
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
        enJeu ? h("details", { style: { marginTop: "12px" } }, h("summary", { style: { cursor: "pointer", minHeight: "36px" } }, sites.length > 1 ? "Aller ailleurs" : "Aller dans une autre pièce"),
          h("ul", { class: "liste" }, voisins.map((l) => h("li", {}, h("button", { type: "button", class: "ligne lien", style: { width: "100%", textDecoration: "none" }, onclick: () => proposer(vue, l) },
            h("span", { class: "ligne-texte" }, h("b", {}, l.nom), h("span", {}, [nomSite(l), l.verrouille ? "Fermée à clé" : l.explore ? "Explorée" : "Inexplorée"].filter(Boolean).join(" · ")))))))) : null));
  };
  rendre(d.vue);
  surveiller(ctx, rendre);
}
