// Durable Object « Partie » : une instance par partie, seule à modifier son état (lot B).
// Appelé en RPC par le Worker (jeu.js, cron.js) ; méthodes et formes : jeu/docs/contrats.md, « Durable Object Partie ».
// Ne fait que fournir le stockage (SQLite du Durable Object, accès synchrone) et l'alarme au déroulement (moteur/deroulement.js).
import { DurableObject } from "cloudflare:workers";
import { Deroulement } from "./moteur/deroulement.js";
import { creerIA } from "./ia/index.js";
import { apresTour } from "./alertes.js";

export class Partie extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS donnees (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)");
    const stock = {
      lire: (cle) => {
        const ligne = sql.exec("SELECT valeur FROM donnees WHERE cle = ?", cle).toArray()[0];
        return ligne ? JSON.parse(ligne.valeur) : null;
      },
      ecrire: (cle, valeur) => { sql.exec("INSERT OR REPLACE INTO donnees (cle, valeur) VALUES (?, ?)", cle, JSON.stringify(valeur)); },
    };
    this.deroulement = new Deroulement({
      stock, ia: creerIA(env), db: env.DB || null,
      apresTour: (partie, recits) => apresTour(env, partie, recits),
      programmer: (ms) => (ms == null ? ctx.storage.deleteAlarm() : ctx.storage.setAlarm(ms)),
    });
  }

  initialiser(init) { return this.deroulement.initialiser(init); }
  vue(compteId) { return this.deroulement.vue(compteId); }
  agir(compteId, demande) { return this.deroulement.agir(compteId, demande); }
  journal(compteId) { return this.deroulement.journal(compteId); }
  quitter(compteId) { return this.deroulement.quitter(compteId); }
  /** Réservé à l'administration : jamais exposé à un joueur (l'état contient la vérité). */
  exporter() { return this.deroulement.exporter(); }
  /** Alarme programmée à chaque échéance (tour, finale, récits en attente) ; la tâche planifiée reste un filet. */
  alarm() { return this.deroulement.alarme(); }
  /** Tour suivant à la demande de l'hôte ou de l'admin (POST /api/parties/:id/avancer). */
  forcer(maintenant) { return this.deroulement.forcer(maintenant ?? Date.now()); }
  /** Appelé par la tâche planifiée quand le tour est échu ; renvoie la prochaine échéance (ms) ou null. */
  avancer(maintenant) { return this.deroulement.avancer(maintenant ?? Date.now()); }
}
