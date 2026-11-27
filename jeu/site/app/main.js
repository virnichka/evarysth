// Application d'une page : routes par chemin (Pages sert index.html pour toute adresse inconnue).
import { trouverRoute } from "./routes.js";
import { h, vider } from "./dom.js";
import { chargerCompte, compteActuel, appliquerAffichage, DEMO } from "./session.js";
import { blocErreur, barreDemo } from "./ui.js";
import { adresse, aller } from "./nav.js";

const racine = document.getElementById("app");
let nettoyages = [];
let generation = 0;

async function afficher() {
  const gen = ++generation;
  for (const f of nettoyages) { try { f(); } catch { /* écran déjà fermé */ } }
  nettoyages = [];
  const trouve = trouverRoute(location.pathname);
  const ctx = {
    params: trouve?.params || {},
    route: trouve?.route,
    racine,
    requete: new URLSearchParams(location.search),
    aller,
    actuel: () => gen === generation,
    quitter: (f) => nettoyages.push(f),
    recharger: () => afficher(),
  };
  try {
    if (!trouve) return pageIntrouvable();
    await chargerCompte();
    ctx.compte = compteActuel();
    if (!trouve.route.public && !ctx.compte) {
      if (trouve.route.motif === "/") return (await import("./ecrans/connexion.js")).connexion(ctx);
      return aller(`/connexion?suite=${encodeURIComponent(location.pathname)}`, { remplacer: true });
    }
    const mod = await import(`./ecrans/${trouve.route.module}.js`);
    if (gen !== generation) return;
    document.title = `${trouve.route.nom} · Evarysth — Enquêtes`;
    await mod[trouve.route.ecran](ctx);
  } catch (e) {
    if (gen !== generation) return;
    if (e.statut === 401) return aller(`/connexion?suite=${encodeURIComponent(location.pathname)}`, { remplacer: true });
    vider(racine).append(h("main", { class: "page etroite" }, blocErreur(e, () => afficher())));
  } finally {
    if (gen === generation) {
      appliquerAffichage();
      barreDemo(DEMO);
      const t = racine.querySelector("h1, [data-focus]");
      if (t && document.activeElement === document.body) { t.setAttribute("tabindex", "-1"); t.focus({ preventScroll: true }); }
    }
  }
}

function pageIntrouvable() {
  vider(racine).append(h("main", { class: "page etroite" },
    h("h1", {}, "Cette porte ne mène nulle part"),
    h("p", {}, "L'adresse ne correspond à aucune page du jeu."),
    h("a", { class: "btn", href: adresse("/") }, "Retour à l'accueil")));
}

// Liens internes : navigation sans rechargement.
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/") || a.hasAttribute("download")) return;
  e.preventDefault();
  history.pushState(null, "", url.pathname + url.search);
  afficher();
});
addEventListener("popstate", afficher);
addEventListener("jeu:naviguer", afficher);

appliquerAffichage();
afficher();
