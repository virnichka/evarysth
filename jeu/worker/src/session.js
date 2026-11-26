// Session du joueur (cookie). Implémentée par le lot A ; le socle ne connaît encore personne.
// Contrat : lireCompte renvoie { id, email, pseudo, role } ou null ; jamais d'exception pour un cookie absent ou périmé.

export const COOKIE_SESSION = "evj_session";

/** @returns {Promise<null | { id: string, email: string, pseudo: string | null, role: "joueur" | "hote" | "admin" }>} */
export async function lireCompte(_request, _env) {
  return null;
}
