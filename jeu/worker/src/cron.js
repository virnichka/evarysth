// Tâche planifiée (toutes les 10 min) : fait avancer chaque partie dont le tour est échu.
// La partie (Durable Object) renvoie sa prochaine échéance, recopiée dans D1 pour la prochaine ronde.

export async function rondeDesTours(env, maintenant = Date.now()) {
  if (!env.DB || !env.PARTIE) return 0;
  const { results } = await env.DB.prepare(
    "SELECT id FROM parties WHERE etat = 'en_cours' AND prochain_tour_le IS NOT NULL AND prochain_tour_le <= ?1 LIMIT 50"
  ).bind(maintenant).all();
  for (const { id } of results) {
    try {
      const stub = env.PARTIE.get(env.PARTIE.idFromName(id));
      const prochain = await stub.avancer(maintenant);
      await env.DB.prepare("UPDATE parties SET prochain_tour_le = ?2 WHERE id = ?1").bind(id, prochain ?? null).run();
    } catch (e) {
      console.error("tour non avancé", id, e?.stack || e);
    }
  }
  return results.length;
}
