// Lot C — module IA interchangeable. Contrat (jeu/docs/contrats.md, « Module ia ») :
//   creerIA(env, { fournisseur? }) → { repondre(personnage, contexte, question), raconter(type, contexte), juger(contexte) }
// Fournisseur par réglage (env.IA_FOURNISSEUR : "workers-ai" | "gemini" | "claude" | "simulee"), modèle par env.IA_MODELE.
// Chaque appel : plafonds (usage.js) → consignes (prompts.js) → fournisseur, avec délai maximal → contrôle de sortie
// (garde.js) → texte, ou texte de secours du scénario (`source: "secours"`). Une erreur n'est jamais levée.
import { choisirFournisseur, neurones } from "./fournisseurs.js";
import { promptPersonnage, promptRecit, promptRevelation, promptJugement, cedeMaintenant } from "./prompts.js";
import { controler, cedes } from "./garde.js";
import { compteur, plafonds, AVIS_FATIGUE } from "./usage.js";
import { citations } from "./simulee.js";

const hasard = (liste) => (liste?.length ? liste[Math.floor(Math.random() * liste.length)] : null);
const journaliser = (quoi, e) => console.error(`ia.${quoi}`, e?.message || e);

/** Coupe une réplique à 4 phrases et 600 caractères ; retire un préfixe « Nom : » et les guillemets d'encadrement. */
export function mettreEnForme(texte, nom = "") {
  let t = String(texte || "").trim();
  if (nom) t = t.replace(new RegExp(`^\\**${nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\**\\s*:\\s*`, "i"), "");
  t = t.replace(/^["«“]\s*([\s\S]*?)\s*["»”]$/, "$1").replace(/\s+/g, " ").trim();
  const phrases = t.match(/[^.!?…]+[.!?…]+["»”)]?|[^.!?…]+$/g) || [t];
  t = phrases.slice(0, 4).join(" ").replace(/\s+/g, " ").trim();
  return t.length > 600 ? t.slice(0, 599).replace(/\s\S*$/, "") + "…" : t;
}

const mots = (t) => String(t || "").split(/\s+/).filter(Boolean).length;

/** Textes de secours (sans IA) : réactions écrites dans le scénario. */
export const secours = {
  personnage(personnage, contexte) {
    const s = personnage?.secours || contexte?.personnage?.secours || {};
    const montre = contexte?.indiceMontre?.id;
    if (montre && s.indices?.[montre]) return s.indices[montre];
    if (cedeMaintenant(contexte)) {
      const c = cedes(contexte).find((x) => x.cedeSi?.indice === montre);
      if (c?.aveu) return c.aveu;
    }
    return hasard(s.defaut) || hasard(s.esquive) || "…";
  },
  esquive(personnage, contexte) {
    const s = personnage?.secours || contexte?.personnage?.secours || {};
    return hasard(s.esquive) || hasard(s.defaut) || "Je préfère ne pas répondre à ça.";
  },
  recit(contexte) { return (contexte?.faits || []).join(" ") || "La nuit passe sans bruit."; },
  revelation(contexte) {
    const votes = (contexte?.joueurs || []).map((j) => (j.votes ? `${j.pseudo} a accusé ${j.votes.map((v) => v.coupable).join(" puis ")}.` : `${j.pseudo} n'a pas voté.`));
    return [...(contexte?.faits || []), ...votes, "Merci d'avoir mené l'enquête !"].join(" ");
  },
  juger(contexte) {
    const b = contexte?.bareme ?? 5;
    if (contexte?.type === "objectif" || !contexte?.vote) return { note: 0, commentaire: "" };
    return { note: Math.min(b, (contexte.vote.juste ? 2 : 0) + citations(contexte)), commentaire: "" };
  },
};

/** Lit `{ note, commentaire }` dans une sortie de modèle (JSON, éventuellement entouré de texte). */
export function lireNote(texte, bareme = 5) {
  const m = String(texte || "").match(/\{[\s\S]*\}/);
  let note = NaN, commentaire = "";
  if (m) { try { const o = JSON.parse(m[0]); note = Number(o.note); commentaire = String(o.commentaire || ""); } catch { /* texte libre */ } }
  if (!Number.isFinite(note)) { const n = String(texte || "").match(/\b([0-9])\s*(?:\/|sur)\s*[0-9]/); note = n ? Number(n[1]) : NaN; }
  if (!Number.isFinite(note)) return null;
  return { note: Math.max(0, Math.min(bareme, Math.round(note))), commentaire: commentaire.slice(0, 300) };
}

/**
 * @param env  variables et liaisons du Worker (AI, DB, IA_FOURNISSEUR, IA_MODELE, IA_PLAFOND_*, IA_DELAI_MS, clés)
 * @param options.fournisseur nom ("simulee"…) ou objet `{ nom, modele, generer }` (tests)
 * @param options.horloge () → ms
 */
export function creerIA(env = {}, options = {}) {
  const f = typeof options.fournisseur === "object" && options.fournisseur
    ? options.fournisseur
    : choisirFournisseur(env, options.fournisseur || env.IA_FOURNISSEUR || "workers-ai");
  const p = plafonds(env);
  const usage = compteur(env.DB || null, p, options.horloge);
  const prixEuros = (e, s) => ((Number(env.IA_PRIX_ENTREE) || 0) * e + (Number(env.IA_PRIX_SORTIE) || 0) * s) / 1e6;

  /** Appel protégé : plafond, délai, comptage. Renvoie le texte du modèle, ou `{ refus }` / null. */
  async function appeler(type, consignes, demande, appel = {}) {
    const ok = await usage.autoriser({ type, ...appel }).catch((e) => (journaliser("plafond", e), { ok: true }));
    if (!ok.ok) {
      await usage.noter({ ...appel, fournisseur: "secours" }).catch((e) => journaliser("usage", e));
      return { refus: ok.raison };
    }
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    let minuteur;
    try {
      const r = await Promise.race([
        f.generer({ ...consignes, demande, signal: ctrl?.signal }),
        new Promise((_, rej) => { minuteur = setTimeout(() => { ctrl?.abort(); rej(new Error("délai dépassé")); }, p.delaiMs); }),
      ]);
      const cout = f.nom === "workers-ai" ? neurones(f.modele, r.jetonsEntree, r.jetonsSortie) : f.nom === "simulee" ? 0 : prixEuros(r.jetonsEntree, r.jetonsSortie);
      await usage.noter({ ...appel, fournisseur: f.nom, jetonsEntree: r.jetonsEntree, jetonsSortie: r.jetonsSortie, cout }).catch((e) => journaliser("usage", e));
      return { texte: String(r.texte || "").trim() };
    } catch (e) {
      journaliser(`${f.nom} ${type}`, e);
      await usage.noter({ ...appel, fournisseur: "secours" }).catch((x) => journaliser("usage", x));
      return null;
    } finally { clearTimeout(minuteur); }
  }

  return {
    fournisseur: f.nom,
    modele: f.modele,

    async repondre(personnage, contexte, question) {
      const cede = cedeMaintenant(contexte);
      const fin = (texte, source, avis) => ({ texte, ...(cede ? { cede: true } : {}), source, ...(avis ? { avis } : {}) });
      try {
        const r = await appeler("personnage", promptPersonnage(contexte, question), { type: "personnage", contexte, question }, contexte.appel);
        if (r?.refus) return fin(secours.personnage(personnage, contexte), "secours", AVIS_FATIGUE);
        const texte = mettreEnForme(r?.texte, contexte.personnage?.nom);
        if (!texte) return fin(secours.personnage(personnage, contexte), "secours");
        const g = controler(texte, { personnageId: contexte.personnage?.id, garde: personnage?.garde, contexte });
        if (!g.ok) {
          console.warn("ia.garde", contexte.personnage?.id, g.raison);
          return fin(secours.esquive(personnage, contexte), "secours");
        }
        return fin(texte, f.nom);
      } catch (e) {
        journaliser("repondre", e);
        return fin(secours.personnage(personnage, contexte), "secours");
      }
    },

    async raconter(type, contexte) {
      const repli = () => (type === "revelation" ? secours.revelation(contexte) : secours.recit(contexte));
      try {
        const consignes = type === "revelation" ? promptRevelation(contexte) : promptRecit(contexte);
        const r = await appeler(type, consignes, { type, contexte }, contexte.appel);
        const texte = String(r?.texte || "").replace(/\s+\n/g, "\n").trim();
        if (!texte || r?.refus || mots(texte) < 20) return { texte: repli(), source: "secours" };
        return { texte: texte.slice(0, 2400), source: f.nom };
      } catch (e) {
        journaliser("raconter", e);
        return { texte: repli(), source: "secours" };
      }
    },

    async juger(contexte) {
      const b = contexte?.bareme ?? 5;
      try {
        const r = await appeler("jugement", promptJugement(contexte), { type: "jugement", contexte }, contexte.appel);
        const n = r?.texte ? lireNote(r.texte, b) : null;
        if (!n) return { ...secours.juger(contexte), source: "secours" };
        // Une justification qui ne cite aucun indice ne peut pas dépasser 1, quoi qu'elle demande.
        if (contexte.type !== "objectif" && citations(contexte) === 0) n.note = Math.min(n.note, 1);
        return { ...n, source: f.nom };
      } catch (e) {
        journaliser("juger", e);
        return { ...secours.juger(contexte), source: "secours" };
      }
    },
  };
}

/**
 * IA minimale des tests du moteur : première réponse de secours, récit = faits, note 0. Le fournisseur simulé
 * complet (alibi, aveu, jugement) passe par `creerIA(env, { fournisseur: "simulee" })`.
 */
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
