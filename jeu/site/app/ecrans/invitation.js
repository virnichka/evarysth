// Page d'invitation /p/<code> : accroche, inscrits, rejoindre (connexion d'abord si besoin).
import { h, vider } from "../dom.js";
import { get, post } from "../api.js";
import { chargement, blocErreur, lien, bouton, annonce } from "../ui.js";
import { blason } from "./connexion.js";
import { lienInvitation, copierLien } from "./attente.js";
import { demanderIdentite } from "./identite.js";

export async function invitation(ctx) {
  const code = ctx.params.code.toUpperCase();
  const page = h("main", { class: "page etroite" }, chargement());
  vider(ctx.racine).append(page);
  let inv;
  try {
    inv = await get(`/api/invitations/${encodeURIComponent(code)}`);
    if (ctx.compte) {
      const { parties } = await get("/api/parties");
      if (parties.some((p) => p.id === code)) return ctx.aller(`/partie/${code}`, { remplacer: true });
    }
  } catch (e) { vider(page).append(blocErreur(e, ctx.recharger)); return; }
  if (!ctx.actuel()) return;

  const noms = (inv.inscrits || []).map((x) => (typeof x === "string" ? x : x.pseudo)).filter(Boolean);
  const hote = typeof inv.hote === "string" ? inv.hote : inv.hote?.pseudo;
  const ouverte = inv.etat === "attente";
  const rejoindre = async () => {
    if (!ctx.compte) return ctx.aller(`/connexion?suite=${encodeURIComponent(`/p/${code}?rejoindre`)}`);
    if (inv.identites) {
      const ok = await demanderIdentite({ initiale: ctx.compte.reglages?.identite, envoyer: (identite) => post(`/api/parties/${code}/rejoindre`, { identite }) });
      if (!ok) return;
    } else await post(`/api/parties/${code}/rejoindre`);
    annonce("Vous voici inscrit. Bienvenue au manoir !");
    ctx.aller(`/partie/${code}/attente`, { remplacer: true });
  };

  vider(page).append(
    h("div", { class: "blason" }, blason(), h("p", { class: "doux", style: { margin: 0 } }, hote ? `${hote} vous invite à une enquête` : "Vous êtes invité à une enquête"), h("h1", {}, inv.titre)),
    h("section", { class: "carte" }, h("p", { class: "recit", style: { fontSize: "1.08rem" } }, inv.accroche),
      h("hr", { class: "filet" }),
      h("p", { class: "doux", style: { margin: 0 } }, noms.length ? `Déjà inscrits : ${noms.join(", ")}` : "Personne n'est encore inscrit.")),
    ouverte
      ? bouton(ctx.compte ? "Rejoindre la partie" : "Rejoindre (connexion par e-mail)", rejoindre, { class: "btn plein" })
      : h("p", { class: "carte", role: "status" }, inv.etat === "en_cours" ? "Cette partie a déjà commencé : on ne peut plus la rejoindre." : "Cette partie est terminée."),
    h("p", { style: { textAlign: "center", marginTop: "14px" } }, h("button", { type: "button", class: "lien", onclick: () => copierLien(lienInvitation(code)) }, "Copier le lien d'invitation")),
    h("p", { class: "petit doux", style: { textAlign: "center" } }, lien("/confidentialite", {}, "Confidentialité et mentions")));

  if (ouverte && ctx.compte && ctx.requete.has("rejoindre")) {
    try { await rejoindre(); } catch (e) { annonce(e.message, "erreur"); }
  }
}
