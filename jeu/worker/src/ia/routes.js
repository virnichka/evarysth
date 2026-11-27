// Lot C — consommation d'IA du jour (page d'administration) : appels et coût estimé, par fournisseur, et plafonds.
import { bilan } from "./usage.js";

export const routes = {
  "GET /api/admin/ia": async ({ env }) => bilan(env.DB || null, env),
};
