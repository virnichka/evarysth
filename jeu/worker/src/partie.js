// Durable Object « Partie » : une instance par partie, seule à modifier son état (lot B).
// Appelé en RPC par le Worker (jeu.js, cron) ; méthodes et formes : jeu/docs/contrats.md, « Durable Object Partie ».
import { DurableObject } from "cloudflare:workers";

export class Partie extends DurableObject {
  async initialiser(_init) { throw new Error("non_implemente"); }
  async vue(_compteId) { throw new Error("non_implemente"); }
  async agir(_compteId, _demande) { throw new Error("non_implemente"); }
  async exporter() { throw new Error("non_implemente"); }
  /** Appelé par la tâche planifiée quand le tour est échu ; renvoie la prochaine échéance (ms) ou null. */
  async avancer(_maintenant) { return null; }
}
