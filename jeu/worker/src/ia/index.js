// Lot C — module IA interchangeable. Contrat (jeu/docs/contrats.md, « Module ia ») :
//   creerIA(env, { fournisseur? }) → { repondre(personnage, contexte, question), raconter(type, contexte), juger(contexte) }
// Fournisseur par réglage (env.IA_FOURNISSEUR : "workers-ai" | "gemini" | "claude" | "simulee"), modèle par env.IA_MODELE.
// Le socle ne fournit que l'IA simulée, utilisée par les tests et quand aucun fournisseur n'est disponible.

export function creerIA(_env, _options = {}) {
  return iaSimulee();
}

export function iaSimulee() {
  return {
    async repondre(personnage, _contexte, _question) {
      return { texte: personnage.secours?.defaut?.[0] || "…", source: "simulee" };
    },
    async raconter(_type, contexte) {
      return { texte: contexte?.faits?.join(" ") || "La nuit passe sans bruit.", source: "simulee" };
    },
    async juger(_contexte) {
      return { note: 0, commentaire: "", source: "simulee" };
    },
  };
}
