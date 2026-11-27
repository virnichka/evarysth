// Envoi d'e-mails par l'API Brevo (lots A et F). Expéditeur : env.EMAIL_FROM / env.EMAIL_NOM ; clé : secret BREVO_API_KEY.
// env.EMAIL_MODE : "ouvert" = envoi normal ; "test" (ou absent, ou inconnu) = envoi aux seuls comptes admin de D1, les autres
// sont journalisés et ignorés sans erreur ; "console" (développement local uniquement) = contenu journalisé, rien n'est envoyé :
// refusé (traité comme "test") dès que la clé Brevo existe, donc jamais en production.
import { ErreurApi } from "./http.js";

const BREVO = "https://api.brevo.com/v3/smtp/email";

/** Adresse masquée pour les journaux (pas de donnée personnelle en clair) : « j***@exemple.fr ». */
export function masquer(email) {
  const [nom, domaine] = String(email).split("@");
  return `${(nom || "?").slice(0, 1)}***@${domaine || "?"}`;
}

export const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const modeEmail = (env) => (env.EMAIL_MODE === "console" && env.BREVO_API_KEY ? "test" : env.EMAIL_MODE || "test");

async function destinataireAutorise(env, a) {
  const mode = modeEmail(env);
  if (mode === "ouvert" || mode === "console") return true;
  if (!env.DB) return false;
  return !!(await env.DB.prepare("SELECT 1 AS ok FROM comptes WHERE email = ?1 AND role = 'admin'").bind(a).first());
}

/**
 * @param {{ a: string, sujet: string, texte: string, html?: string }} message
 * @returns {Promise<{ envoye: boolean, motif?: string }>} ; lève ErreurApi si l'envoi est impossible (clé absente, refus Brevo).
 */
export async function envoyerEmail(env, { a, sujet, texte, html }) {
  if (!(await destinataireAutorise(env, a))) {
    console.log(`e-mail ignoré (EMAIL_MODE=${modeEmail(env)}) : « ${sujet} » pour ${masquer(a)}`);
    return { envoye: false, motif: "mode_test" };
  }
  if (modeEmail(env) === "console") {
    console.log(`e-mail (console) pour ${masquer(a)} : « ${sujet} »\n${texte}`);
    return { envoye: false, motif: "console" };
  }
  if (!env.BREVO_API_KEY) {
    console.error(`e-mail non envoyé : secret BREVO_API_KEY absent (« ${sujet} » pour ${masquer(a)})`);
    throw new ErreurApi("erreur_serveur", "L'envoi d'e-mails n'est pas encore configuré : réessayez plus tard.");
  }
  if (!env.EMAIL_FROM) throw new ErreurApi("erreur_serveur", "Expéditeur des e-mails non configuré.");
  let res;
  try {
    res = await fetch(BREVO, {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: env.EMAIL_FROM, name: env.EMAIL_NOM || "Evarysth" },
        to: [{ email: a }],
        subject: sujet,
        textContent: texte,
        ...(html ? { htmlContent: html } : {}),
      }),
    });
  } catch (e) {
    console.error(`Brevo injoignable pour ${masquer(a)} :`, e?.message || e);
    throw new ErreurApi("erreur_serveur", "L'e-mail n'a pas pu partir : réessayez dans un instant.");
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    console.error(`Brevo a refusé l'e-mail pour ${masquer(a)} : ${res.status} ${detail}`);
    throw new ErreurApi("erreur_serveur", "L'e-mail n'a pas pu partir : réessayez dans un instant.");
  }
  return { envoye: true };
}

/** Gabarit HTML sobre commun aux e-mails du jeu (contenu déjà échappé). */
export function gabarit(env, titre, corpsHtml) {
  const nom = echapper(env.EMAIL_NOM || "Evarysth — Enquêtes");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${echapper(titre)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f4f1ea;font-family:Georgia,'Times New Roman',serif;color:#1d1b18">
<div style="max-width:480px;margin:0 auto;background:#fffdf8;border:1px solid #e2dccf;border-radius:8px;padding:28px 24px">
<p style="margin:0 0 20px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#7a7163">${nom}</p>
${corpsHtml}
</div></body></html>`;
}

export function emailCode(env, code) {
  const sujet = `Votre code de connexion : ${code}`;
  const texte = `Bonjour,\n\nVotre code de connexion est : ${code}\n\nIl est valable 10 minutes. Si vous n'avez rien demandé, ignorez ce message.\n\n${env.EMAIL_NOM || "Evarysth — Enquêtes"}`;
  const html = gabarit(env, sujet, `<p style="margin:0 0 12px;font-size:16px">Votre code de connexion :</p>
<p style="margin:0 0 20px;font-size:34px;letter-spacing:.3em;font-family:'Courier New',monospace;font-weight:bold">${echapper(code)}</p>
<p style="margin:0;font-size:14px;color:#5c554a">Valable 10 minutes. Si vous n'avez rien demandé, ignorez ce message.</p>`);
  return { sujet, texte, html };
}

export function emailLancement(env, { id, titre, pseudo }) {
  const lien = `${(env.SITE_URL || "https://jeu.evarysth.fr").replace(/\/$/, "")}/p/${id}`;
  const sujet = `L'enquête commence : ${titre}`;
  const salut = pseudo ? `Bonjour ${pseudo},` : "Bonjour,";
  const texte = `${salut}\n\nLa partie « ${titre} » vient d'être lancée. Votre rôle vous attend :\n${lien}\n\nBonne enquête !\n\n${env.EMAIL_NOM || "Evarysth — Enquêtes"}`;
  const html = gabarit(env, sujet, `<p style="margin:0 0 12px;font-size:16px">${echapper(salut)}</p>
<p style="margin:0 0 20px;font-size:16px">La partie <strong>${echapper(titre)}</strong> vient d'être lancée. Votre rôle vous attend.</p>
<p style="margin:0 0 20px"><a href="${echapper(lien)}" style="display:inline-block;background:#1d1b18;color:#fffdf8;text-decoration:none;padding:12px 20px;border-radius:6px;font-size:15px">Ouvrir la partie</a></p>
<p style="margin:0;font-size:13px;color:#7a7163">${echapper(lien)}</p>`);
  return { sujet, texte, html };
}
