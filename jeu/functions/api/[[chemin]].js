// Relais de jeu.evarysth.fr/api/* vers le Worker du jeu (liaison de service API, wrangler.toml).
export async function onRequest({ request, env }) {
  if (!env.API) return new Response(JSON.stringify({ erreur: { code: "erreur_serveur", message: "API non reliée" } }), { status: 503, headers: { "content-type": "application/json" } });
  return env.API.fetch(request);
}
