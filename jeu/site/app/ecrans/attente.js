// Salle d'attente : lien d'invitation (WhatsApp), inscrits ; l'hôte lance la partie ou exclut un inscrit.
import { h, vider } from "../dom.js";
import { get, post, put } from "../api.js";
import { adresse } from "../nav.js";
import { entete, chargement, blocErreur, bouton, annonce, confirmer, icone, aideIphone, feuille } from "../ui.js";
import { REGLAGES, LIMITES } from "../../commun/contrat.js";
import { demanderIdentite, nomComplet } from "./identite.js";

export const lienInvitation = (code) => `${location.origin}${adresse(`/p/${code}`)}`;

export async function copierLien(texte) {
  try { await navigator.clipboard.writeText(texte); annonce("Lien copié : collez-le dans WhatsApp."); }
  catch {
    const champ = h("input", { value: texte, readonly: true, class: "code-saisie", style: { letterSpacing: "0", fontSize: "1rem" }, "aria-label": "Lien d'invitation" });
    feuille("Copiez ce lien", [h("p", {}, "Sélectionnez le lien puis copiez-le :"), h("label", { class: "champ" }, champ)]);
    champ.select();
  }
}

const nomDe = (liste, id) => liste.find((x) => x.id === id)?.nom || id;

export async function attente(ctx) {
  const id = ctx.params.id;
  const corps = h("main", { class: "page" }, chargement());
  vider(ctx.racine).append(entete("Salle d'attente", { sousTitre: `Partie ${id}` }), corps);

  const dessiner = async (premiere) => {
    let d;
    try { d = await get(`/api/parties/${id}`); }
    catch (e) { if (premiere) vider(corps).append(blocErreur(e, ctx.recharger)); return; }
    if (!ctx.actuel()) return;
    const { partie, inscrits } = d;
    if (partie.etat !== "attente") return ctx.aller(`/partie/${id}`, { remplacer: true });
    const hote = partie.hote?.compteId === ctx.compte.id;
    const r = partie.reglages || {};
    const min = LIMITES.joueursMin;
    const url = lienInvitation(id);
    const moi = inscrits.find((x) => x.compteId === ctx.compte.id);
    const sansIdentite = partie.identites ? inscrits.filter((x) => !x.identite).length : 0;
    const saisir = async () => {
      const ok = await demanderIdentite({ initiale: moi?.identite || ctx.compte.reglages?.identite, envoyer: (identite) => put(`/api/parties/${id}/identite`, { identite }) });
      if (ok) { annonce(`Dans l'histoire, vous serez ${nomComplet(ok)}.`); dessiner(); }
    };
    const texte = `Rejoins mon enquête « ${partie.titre} » sur Evarysth — Enquêtes :`;
    vider(corps).append(
      h("section", { class: "carte" },
        h("h2", { style: { marginTop: 0 } }, partie.titre),
        h("p", { class: "doux" }, [nomDe(REGLAGES.modes, r.mode), nomDe(REGLAGES.durees, r.duree), r.rythme === "hote" ? "rythme par l'hôte" : null, nomDe(REGLAGES.tons, r.ton), `difficulté ${nomDe(REGLAGES.difficultes, r.difficulte).toLowerCase()}`].filter(Boolean).join(" · ")),
        h("p", { style: { marginBottom: "6px" } }, "Lien d'invitation :"),
        h("p", { class: "code-saisie", style: { letterSpacing: ".06em", fontSize: "1rem", overflowWrap: "anywhere" } }, url),
        h("div", { class: "rangee" },
          h("button", { type: "button", class: "btn", onclick: () => copierLien(url) }, icone("copier"), "Copier le lien"),
          navigator.share ? h("button", { type: "button", class: "btn discret", onclick: () => navigator.share({ title: partie.titre, text: texte, url }).catch(() => {}) }, icone("partager"), "Partager")
            : h("a", { class: "btn discret", href: `https://wa.me/?text=${encodeURIComponent(`${texte} ${url}`)}`, target: "_blank", rel: "noopener" }, icone("partager"), "WhatsApp"))),
      partie.identites && moi ? h("section", { class: "carte" },
        h("h2", { style: { marginTop: 0 } }, "Votre personnage dans l'histoire"),
        moi.identite
          ? h("p", {}, "Vous jouerez sous le nom de ", h("b", {}, nomComplet(moi.identite)), ". Votre rôle vous sera révélé au lancement.")
          : h("p", { role: "status" }, "Indiquez votre prénom et votre genre : votre rôle prendra votre nom dans l'enquête."),
        bouton(moi.identite ? "Modifier" : "Donner mon identité", saisir, { class: moi.identite ? "btn discret" : "btn plein" })) : null,
      h("section", { class: "carte" },
        h("h2", { style: { marginTop: 0 } }, `Inscrits (${inscrits.length}${r.maxJoueurs ? ` sur ${r.maxJoueurs}` : ""})`),
        h("ul", { class: "liste" }, inscrits.map((x) => h("li", { class: "ligne" },
          h("div", { class: "ligne-texte" }, h("b", {}, x.pseudo), h("span", {}, [x.hote ? "Hôte" : x.compteId === ctx.compte.id ? "Vous" : "Joueur",
            partie.identites ? (x.identite ? nomComplet(x.identite) : "identité à donner") : null].filter(Boolean).join(" · "))),
          hote && !x.hote ? bouton("Exclure", async () => {
            if (!(await confirmer("Exclure ce joueur ?", `${x.pseudo} ne fera plus partie de la partie (il pourra la rejoindre de nouveau avec le lien).`, "Exclure", { danger: true }))) return;
            await post(`/api/parties/${id}/exclure`, { compteId: x.compteId });
            annonce(`${x.pseudo} a été exclu.`);
            dessiner();
          }, { class: "btn discret petit" }) : null)))),
      hote
        ? h("section", { class: "carte" },
          h("p", {}, inscrits.length < min ? `Il faut au moins ${min} joueurs pour lancer.`
            : sansIdentite ? `Encore ${sansIdentite} inscrit${sansIdentite > 1 ? "s" : ""} sans identité dans l'histoire : le lancement attend que chacun l'ait donnée.` : "Tout le monde est là ? Au lancement, chacun reçoit son rôle secret et la partie commence pour tous."),
          bouton("Lancer la partie", async () => {
            if (!(await confirmer("Lancer la partie ?", "Les inscriptions seront closes et chacun recevra son rôle.", "Lancer"))) return;
            await post(`/api/parties/${id}/lancer`, {});
            ctx.aller(`/partie/${id}/role`, { remplacer: true });
          }, { class: "btn plein", disabled: inscrits.length < min || sansIdentite > 0 }))
        : h("p", { class: "carte", role: "status" }, h("span", { class: "chargement", style: { minHeight: 0 } }, h("span", { class: "flamme", "aria-hidden": "true" }), "En attente du lancement par l'hôte…")),
      aideIphone());
  };
  await dessiner(true);
  const t = setInterval(() => dessiner(), 8000);
  ctx.quitter(() => clearInterval(t));
}
