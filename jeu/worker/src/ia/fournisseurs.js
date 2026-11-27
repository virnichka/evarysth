// Fournisseurs d'IA (lot C), tous derrière la même forme :
//   generer({ systeme, messages: [{ role: "user" | "assistant", content }], maxJetons, temperature, demande, signal })
//     → { texte, jetonsEntree, jetonsSortie }
// `demande` ({ type, contexte, question }) ne sert qu'à l'IA simulée ; les autres n'envoient que `systeme` et `messages`.
import { genererSimule } from "./simulee.js";

/** Modèle par défaut de chaque fournisseur (remplacé par env.IA_MODELE). */
export const MODELES = {
  "workers-ai": "@cf/mistralai/mistral-small-3.1-24b-instruct",
  gemini: "gemini-2.5-flash",
  claude: "claude-haiku-5-5",
  simulee: "simulee",
};

/** Tarifs Workers AI en neurones par million de jetons (entrée / sortie), page « Pricing » de Cloudflare. */
export const NEURONES = {
  "@cf/google/gemma-4-26b-a4b-it": [9091, 27273],
  "@cf/meta/llama-4-scout-17b-16e-instruct": [24545, 77273],
  "@cf/mistralai/mistral-small-3.1-24b-instruct": [31876, 50488],
  "@cf/qwen/qwen3-30b-a3b-fp8": [4625, 30475],
  "@cf/openai/gpt-oss-20b": [18182, 27273],
};
const NEURONES_INCONNU = [32000, 80000]; // modèle absent de la table : estimation prudente

export function neurones(modele, entree, sortie) {
  const [e, s] = NEURONES[modele] || NEURONES_INCONNU;
  return (entree * e + sortie * s) / 1e6;
}

/** Retire le raisonnement éventuel et les habillages (préfixe de nom, guillemets) d'une sortie de modèle. */
export function nettoyer(texte) {
  return String(texte || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<\|[^|]*\|>/g, "")
    .trim();
}

const estimerJetons = (t) => Math.ceil(String(t || "").length / 3.5);

function workersAi(env, modele) {
  if (!env.AI?.run) return null;
  return {
    nom: "workers-ai", modele,
    async generer({ systeme, messages, maxJetons, temperature }) {
      const r = await env.AI.run(modele, { messages: [{ role: "system", content: systeme }, ...messages], max_tokens: maxJetons, temperature });
      return lireSortieOpenAI(r, systeme, messages);
    },
  };
}

/** Sortie Workers AI : `response` (format historique) ou `choices` (format compatible OpenAI). */
export function lireSortieOpenAI(r, systeme = "", messages = []) {
  const texte = typeof r?.response === "string" ? r.response : r?.choices?.[0]?.message?.content ?? r?.result?.response ?? "";
  const u = r?.usage || r?.result?.usage || {};
  return {
    texte: nettoyer(texte),
    jetonsEntree: u.prompt_tokens ?? estimerJetons(systeme + messages.map((m) => m.content).join(" ")),
    jetonsSortie: u.completion_tokens ?? estimerJetons(texte),
  };
}

function gemini(env, modele) {
  if (!env.GEMINI_API_KEY) return null;
  return {
    nom: "gemini", modele,
    async generer({ systeme, messages, maxJetons, temperature, signal }) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent`;
      const corps = {
        systemInstruction: { parts: [{ text: systeme }] },
        contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: maxJetons, temperature },
      };
      const res = await fetch(url, { method: "POST", signal, headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY }, body: JSON.stringify(corps) });
      if (!res.ok) throw new Error(`gemini ${res.status}`);
      const r = await res.json();
      const texte = (r.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
      return { texte: nettoyer(texte), jetonsEntree: r.usageMetadata?.promptTokenCount ?? 0, jetonsSortie: r.usageMetadata?.candidatesTokenCount ?? 0 };
    },
  };
}

function claude(env, modele) {
  if (!env.ANTHROPIC_API_KEY) return null;
  return {
    nom: "claude", modele,
    async generer({ systeme, messages, maxJetons, temperature, signal }) {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", signal,
        headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: modele, max_tokens: maxJetons, temperature, system: systeme, messages }),
      });
      if (!res.ok) throw new Error(`claude ${res.status}`);
      const r = await res.json();
      const texte = (r.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
      return { texte: nettoyer(texte), jetonsEntree: r.usage?.input_tokens ?? 0, jetonsSortie: r.usage?.output_tokens ?? 0 };
    },
  };
}

export const simulee = () => ({ nom: "simulee", modele: "simulee", generer: async (o) => genererSimule(o) });

const FABRIQUES = { "workers-ai": workersAi, gemini, claude, simulee: () => simulee() };

/**
 * Fournisseur réglé par `env.IA_FOURNISSEUR` (modèle `env.IA_MODELE`). Sans clé ou sans liaison, repli sur Workers AI,
 * puis sur l'IA simulée (réponses tirées du scénario) : le jeu reste jouable.
 */
export function choisirFournisseur(env = {}, nom = env.IA_FOURNISSEUR || "workers-ai") {
  const fab = FABRIQUES[nom];
  const modele = (nom === (env.IA_FOURNISSEUR || "workers-ai") && env.IA_MODELE) || MODELES[nom];
  const f = fab?.(env, modele);
  if (f) return f;
  if (nom !== "workers-ai" && nom !== "simulee") return choisirFournisseur(env, "workers-ai");
  return simulee();
}
