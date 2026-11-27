// Banc d'essai de l'API pour les tests : faux D1 (d1.mjs), faux Durable Object, Brevo simulé, clients avec cookie.
// const banc = creerBanc() ; const julie = await banc.connecter("julie@exemple.test", { pseudo: "Julie", role: "hote" }) ;
// await julie.post("/api/parties", { … }) → { statut, corps, entetes }.
import { traiter } from "../../worker/src/routes.js";
import { creerD1 } from "./d1.mjs";
import { Deroulement } from "../../worker/src/moteur/deroulement.js";
import { iaSimulee } from "../../worker/src/ia/index.js";
import { apresTour } from "../../worker/src/alertes.js";

/** Faux Durable Object `Partie` : enregistre les appels, `initialiser` renvoie une échéance à +1 h. */
export function fauxPartie() {
  const appels = [];
  return {
    appels,
    idFromName: (nom) => `id:${nom}`,
    get: (id) => ({
      initialiser: async (init) => { appels.push({ id, methode: "initialiser", init }); return { prochainTourLe: init.maintenant + 3_600_000 }; },
      avancer: async () => null,
      quitter: async (compteId) => { appels.push({ id, methode: "quitter", compteId }); return {}; },
    }),
  };
}

/** Remplace fetch par un faux Brevo ; `emails` reçoit chaque e-mail envoyé. Rendre la main avec `restaurer()`. */
export function fauxBrevo({ statut = 201 } = {}) {
  const origine = globalThis.fetch, emails = [];
  globalThis.fetch = async (url, init) => {
    if (String(url) !== "https://api.brevo.com/v3/smtp/email") throw new Error(`fetch inattendu : ${url}`);
    emails.push({ entetes: init.headers, ...JSON.parse(init.body) });
    return new Response(JSON.stringify({ messageId: "x" }), { status: statut });
  };
  return { emails, restaurer: () => (globalThis.fetch = origine), dernierCode: (a) => {
    const m = [...emails].reverse().find((e) => e.to[0].email === a);
    return m?.subject.match(/(\d{6})/)?.[1] ?? null;
  } };
}

/**
 * Vrai moteur du lot B (moteur/deroulement.js) derrière l'interface RPC du Durable Object : une instance par partie,
 * stockage en mémoire, IA simulée, même base D1 que le Worker, alertes du lot F (avec `env`). `instances` : Map id → Deroulement.
 */
export function partieReelle(db, env = null) {
  const instances = new Map(), appels = [];
  const stockMemoire = () => { const m = new Map(); return { lire: (c) => (m.has(c) ? structuredClone(m.get(c)) : null), ecrire: (c, v) => m.set(c, structuredClone(v)) }; };
  return {
    appels, instances,
    idFromName: (nom) => `id:${nom}`,
    get: (id) => {
      if (!instances.has(id)) instances.set(id, new Deroulement({ stock: stockMemoire(), ia: iaSimulee(), db, ...(env ? { apresTour: (p, r) => apresTour(env, p, r) } : {}) }));
      const d = instances.get(id);
      return new Proxy(d, { get: (cible, methode) => (typeof cible[methode] === "function"
        ? (...args) => { appels.push({ id, methode }); return cible[methode](...args); } : cible[methode]) });
    },
  };
}

export function creerBanc({ partieReelle: reelle = false, ...envEnPlus } = {}) {
  const DB = creerD1();
  const env = { DB, PARTIE: null, EMAIL_MODE: "ouvert", BREVO_API_KEY: "cle-de-test", EMAIL_FROM: "jeu@exemple.test", EMAIL_NOM: "Test", SITE_URL: "https://jeu.exemple.test", ...envEnPlus };
  env.PARTIE = reelle ? partieReelle(DB, env) : fauxPartie();
  const attentes = [];
  const ctx = { waitUntil: (p) => attentes.push(p) };

  function client(ip = "203.0.113.1") {
    let cookie = null;
    const appel = async (m, chemin, corps, entetes = {}) => {
      const h = { "cf-connecting-ip": ip, ...entetes };
      if (cookie) h.cookie = cookie;
      if (corps !== undefined) h["content-type"] = "application/json";
      const res = await traiter(new Request(`https://jeu.exemple.test${chemin}`, { method: m, headers: h, body: corps === undefined ? undefined : JSON.stringify(corps) }), env, ctx);
      const sc = res.headers.get("set-cookie");
      if (sc) { const v = sc.split(";")[0]; cookie = v.endsWith("=") ? null : v; }
      const texte = await res.text();
      await Promise.all(attentes.splice(0));
      return { statut: res.status, corps: texte ? JSON.parse(texte) : null, entetes: res.headers };
    };
    return {
      get cookie() { return cookie; }, set cookie(v) { cookie = v; },
      get: (c) => appel("GET", c), post: (c, b = {}) => appel("POST", c, b), patch: (c, b) => appel("PATCH", c, b),
      put: (c, b) => appel("PUT", c, b), del: (c) => appel("DELETE", c), appel,
    };
  }

  /** Compte connecté (code demandé puis vérifié, Brevo simulé), rôle et pseudo posés si demandés. */
  async function connecter(email, { pseudo, role, ip } = {}) {
    const brevo = fauxBrevo();
    try {
      const c = client(ip);
      const r1 = await c.post("/api/auth/code", { email });
      if (r1.statut !== 204) throw new Error(`code non envoyé : ${JSON.stringify(r1.corps)}`);
      const r2 = await c.post("/api/auth/verifier", { email, code: brevo.dernierCode(email.toLowerCase()) });
      if (r2.statut !== 200) throw new Error(`code refusé : ${JSON.stringify(r2.corps)}`);
      c.compte = r2.corps.compte;
      if (role) await env.DB.prepare("UPDATE comptes SET role = ?2 WHERE id = ?1").bind(c.compte.id, role).run();
      if (pseudo) await c.patch("/api/moi", { pseudo });
      return c;
    } finally { brevo.restaurer(); }
  }

  /** Dépose un scénario directement en base (sans passer par l'API d'administration). */
  async function scenario(s, visibilite = "public") {
    await env.DB.prepare("INSERT INTO scenarios (id, titre, fiche, contenu, visibilite, maj_le) VALUES (?1, ?2, ?3, ?4, ?5, 0)")
      .bind(s.id, s.fiche.titre, JSON.stringify(s.fiche), JSON.stringify(s), visibilite).run();
  }

  return { env, ctx, client, connecter, scenario };
}
