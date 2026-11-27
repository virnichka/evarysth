// Table des écrans (adresse → module de site/app/ecrans/ et fonction exportée). Données pures, lues aussi par les tests.
export const ROUTES_ECRANS = [
  { motif: "/", module: "accueil", ecran: "accueil", nom: "Accueil (mes parties)" },
  { motif: "/connexion", module: "connexion", ecran: "connexion", nom: "Connexion", public: true },
  { motif: "/confidentialite", module: "confidentialite", ecran: "confidentialite", nom: "Confidentialité et mentions", public: true },
  { motif: "/p/:code", module: "invitation", ecran: "invitation", nom: "Invitation", public: true },
  { motif: "/creer", module: "creation", ecran: "creation", nom: "Création de partie" },
  { motif: "/reglages", module: "reglages", ecran: "reglages", nom: "Réglages" },
  { motif: "/admin", module: "admin", ecran: "admin", nom: "Administration" },
  { motif: "/partie/:id", module: "partie", ecran: "aiguillage", nom: "Partie (aiguillage)" },
  { motif: "/partie/:id/attente", module: "attente", ecran: "attente", nom: "Salle d'attente" },
  { motif: "/partie/:id/plan", module: "plan", ecran: "plan", nom: "Plan", onglet: "plan" },
  { motif: "/partie/:id/piece", module: "piece", ecran: "piece", nom: "Pièce", onglet: "plan" },
  { motif: "/partie/:id/interrogatoire/:personnage", module: "interrogatoire", ecran: "interrogatoire", nom: "Interrogatoire", onglet: "plan" },
  { motif: "/partie/:id/indices", module: "indices", ecran: "indices", nom: "Indices", onglet: "indices" },
  { motif: "/partie/:id/messages", module: "messages", ecran: "messages", nom: "Messages", onglet: "messages" },
  { motif: "/partie/:id/messages/:avec", module: "messages", ecran: "conversation", nom: "Conversation", onglet: "messages" },
  { motif: "/partie/:id/role", module: "role", ecran: "role", nom: "Mon rôle", onglet: "role" },
  { motif: "/partie/:id/journal", module: "journal", ecran: "journal", nom: "Journal" },
  { motif: "/partie/:id/vote", module: "vote", ecran: "vote", nom: "Vote" },
  { motif: "/partie/:id/revelation", module: "revelation", ecran: "revelation", nom: "Révélation" },
];

export function trouverRoute(chemin) {
  const morceaux = chemin.replace(/\/+$/, "").split("/").filter(Boolean);
  for (const r of ROUTES_ECRANS) {
    const m = r.motif.split("/").filter(Boolean);
    if (m.length !== morceaux.length) continue;
    const params = {};
    if (m.every((p, i) => (p.startsWith(":") ? ((params[p.slice(1)] = decodeURIComponent(morceaux[i])), true) : p === morceaux[i]))) return { route: r, params };
  }
  return null;
}
