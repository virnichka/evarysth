// GET /api/sante : le Worker répond, version déployée, base joignable.
import { VERSION_CONTRAT } from "../../site/commun/contrat.js";

export const routes = {
  "GET /api/sante": async ({ env }) => {
    let base = "absente";
    if (env.DB) {
      try { await env.DB.prepare("SELECT 1").first(); base = "ok"; } catch { base = "erreur"; }
    }
    return { ok: true, version: env.VERSION || "dev", contrat: VERSION_CONTRAT, base };
  },
};
