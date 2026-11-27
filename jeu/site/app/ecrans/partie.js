// Cadre commun des écrans de partie : chargement de la vue joueur, barre du haut, onglets du bas.
import { h, vider, quandCourt } from "../dom.js";
import { get } from "../api.js";
import { chargerTheme } from "../theme.js";
import { lien, icone, chargement, blocErreur } from "../ui.js";

const vues = new Map();
export const vueEnCache = (id) => vues.get(id);
export const memoriserVue = (vue) => { if (vue?.partie?.id) vues.set(vue.partie.id, vue); return vue; };

/** Aiguillage /partie/<id> : salle d'attente, plan ou révélation selon l'état. */
export async function aiguillage(ctx) {
  const id = ctx.params.id;
  vider(ctx.racine).append(chargement());
  const { partie } = await get(`/api/parties/${id}`);
  if (!ctx.actuel()) return;
  if (partie.etat === "attente") return ctx.aller(`/partie/${id}/attente`, { remplacer: true });
  if (partie.etat === "finie" || partie.phase === "revelation") return ctx.aller(`/partie/${id}/revelation`, { remplacer: true });
  if (partie.etat === "arretee") {
    vider(ctx.racine).append(h("main", { class: "page etroite" }, h("section", { class: "carte" }, h("h1", {}, "Partie arrêtée"),
      h("p", {}, "L'administration a arrêté cette partie."), lien("/", { class: "btn" }, "Retour à l'accueil"))));
    return;
  }
  ctx.aller(`/partie/${id}/plan`, { remplacer: true });
}

/** Charge vue + thème. Renvoie null (et affiche l'erreur) en cas d'échec. */
export async function chargerPartie(ctx) {
  const id = ctx.params.id;
  if (!vues.has(id)) vider(ctx.racine).append(chargement("Le manoir s'éclaire…"));
  try {
    const [vue, theme] = await Promise.all([get(`/api/parties/${id}/etat`), chargerTheme(vues.get(id)?.plan?.theme)]);
    memoriserVue(vue);
    const themeVue = vue.plan?.theme && vue.plan.theme !== theme.id ? await chargerTheme(vue.plan.theme) : theme;
    return ctx.actuel() ? { vue, theme: themeVue } : null;
  } catch (e) {
    if (!ctx.actuel()) return null;
    if (e.code === "action_impossible" || e.code === "conflit") { ctx.aller(`/partie/${id}/attente`, { remplacer: true }); return null; }
    if (e.statut === 401) throw e;
    vider(ctx.racine).append(h("main", { class: "page etroite" }, blocErreur(e, ctx.recharger)));
    return null;
  }
}

/** Personnes présentes, sauf son propre personnage (déjà dans `vue.moi`). */
export const autresPresents = (vue) => (vue.presents || []).filter((p) => p.joueur?.compteId !== vue.moi?.compteId);

/** Tous les personnages connus (distribution publique, sinon les présents vus). */
export function distribution(vue) {
  const liste = vue.personnages?.length ? vue.personnages : vue.presents || [];
  const parId = new Map(liste.map((p) => [p.id, { ...p }]));
  for (const p of vue.presents || []) parId.set(p.id, { ...parId.get(p.id), ...p, portrait: parId.get(p.id)?.portrait || p.portrait });
  const moi = vue.moi?.personnage;
  if (moi && !parId.has(moi.id)) parId.set(moi.id, { id: moi.id, nom: moi.nom, presentation: moi.presentation, portrait: moi.portrait, joueur: { compteId: vue.moi.compteId, pseudo: vue.moi.pseudo } });
  return parId;
}

const ONGLETS = [["plan", "Plan"], ["indices", "Indices"], ["messages", "Messages"], ["role", "Rôle"]];

/** Dessine le cadre et renvoie l'élément où placer le contenu. */
export function cadre(ctx, vue, { onglet, titre, large = false } = {}) {
  const p = vue.partie;
  const id = p.id;
  const n = vue.moi?.actionsRestantes ?? 0;
  const sous = p.phase === "vote" ? `Dernier tour · vote${vue.vote?.limite ? `, clôture ${quandCourt(vue.vote.limite)}` : ""}`
    : p.phase === "cloture" ? "Votes clos · la vérité s'écrit" : p.phase === "revelation" ? "La vérité est connue" : `Tour ${p.tour}/${p.nbTours}${p.prochainTourLe ? ` · suite ${quandCourt(p.prochainTourLe)}` : ""}`;
  const badge = (x) => (x ? h("span", { class: "badge", "aria-label": `${x} non lu${x > 1 ? "s" : ""}` }, String(x)) : null);
  const corps = h("main", { class: ["jeu-corps", large && "large"], id: "contenu" });
  const bandeau = p.phase === "vote" && onglet !== "vote"
    ? h("div", { class: "bandeau", role: "status" }, h("span", {}, vue.vote?.monVote ? "Votre vote est enregistré (modifiable)." : "Le vote est ouvert : qui a fait le coup ?"), lien(`/partie/${id}/vote`, {}, vue.vote?.monVote ? "Revoir" : "Voter"))
    : p.phase === "revelation" ? h("div", { class: "bandeau", role: "status" }, h("span", {}, "La révélation est ouverte."), lien(`/partie/${id}/revelation`, {}, "Découvrir"))
      : p.phase === "cloture" ? h("div", { class: "bandeau", role: "status" }, h("span", {}, "Les votes sont clos : le maître du jeu prépare la révélation.")) : null;
  vider(ctx.racine).append(h("div", { class: "jeu" },
    h("header", { class: "jeu-haut" }, h("div", { class: "jeu-haut-int" },
      lien("/", { class: "icone-btn", "aria-label": "Mes parties" }, icone("maison")),
      h("div", { class: "jeu-titre" }, h("h1", {}, titre || p.titre), h("p", {}, sous)),
      p.phase === "jeu" ? h("div", { class: "actions-restantes", role: "img", "aria-label": `${n} action${n > 1 ? "s" : ""} restante${n > 1 ? "s" : ""} ce tour` },
        Array.from({ length: Math.max(n, 3) }, (_, i) => h("i", { class: i < n ? "oui" : null }))) : null,
      lien(`/partie/${id}/journal`, { class: "icone-btn", "aria-label": vue.journal?.nonLu ? "Journal (nouveau récit)" : "Journal", style: { position: "relative" } }, icone("journal"),
        vue.journal?.nonLu ? h("span", { class: "badge", style: { position: "absolute", top: "4px", right: "2px", minWidth: "10px", height: "10px", padding: 0 } }) : null),
      lien("/reglages", { class: "icone-btn", "aria-label": "Réglages" }, icone("reglages")))),
    h("div", { style: { maxWidth: "46rem", margin: "0 auto", width: "100%", padding: bandeau ? "10px 16px 0" : 0 } }, bandeau),
    corps,
    h("nav", { class: "onglets", "aria-label": "Sections de la partie" }, h("ul", {}, ONGLETS.map(([k, t]) => h("li", {},
      lien(`/partie/${id}/${k}`, { "aria-current": onglet === k ? "page" : null }, icone(k), t,
        k === "messages" ? badge(vue.messagesNonLus) : null)))))));
  return corps;
}

/** Rafraîchit la vue périodiquement et appelle `apres(vue)` si elle a changé. */
export function surveiller(ctx, apres, ms = 30000) {
  let derniere = JSON.stringify(vueEnCache(ctx.params.id));
  const t = setInterval(async () => {
    if (document.hidden) return;
    try {
      const v = memoriserVue(await get(`/api/parties/${ctx.params.id}/etat`));
      const j = JSON.stringify(v);
      if (j !== derniere && ctx.actuel()) { derniere = j; apres(v); }
    } catch { /* réseau : on réessaiera */ }
  }, ms);
  ctx.quitter(() => clearInterval(t));
}
