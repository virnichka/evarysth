// Worker du jeu (evarysth-jeu-api) : API sous /api/, relayée par les Pages Functions de jeu.evarysth.fr.
import { traiter } from "./routes.js";
import { rondeDesTours } from "./cron.js";

export { Partie } from "./partie.js";

export default {
  fetch: (request, env, ctx) => traiter(request, env, ctx),
  scheduled: (controller, env, ctx) => ctx.waitUntil(rondeDesTours(env, controller.scheduledTime)),
};
