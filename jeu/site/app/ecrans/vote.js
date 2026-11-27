// Vote : désigner un coupable et justifier (modifiable jusqu'à l'heure limite).
import { h, quand } from "../dom.js";
import { post, get } from "../api.js";
import { annonce, texteErreur, lien } from "../ui.js";
import { chargerPartie, cadre, distribution, memoriserVue } from "./partie.js";
import { LIMITES } from "../../commun/contrat.js";

export async function vote(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const { theme } = d;
  const id = ctx.params.id;
  const rendre = (vue) => {
    const corps = cadre(ctx, vue, { onglet: null, titre: "Le vote" });
    const v = vue.vote || {};
    if (vue.partie.phase === "cloture") { corps.append(h("p", { class: "carte" }, "Les votes sont clos : le maître du jeu prépare la révélation. Revenez dans quelques minutes.")); return; }
    if (vue.partie.phase === "revelation") { corps.append(h("p", { class: "carte" }, "Le vote est clos. ", lien(`/partie/${id}/revelation`, {}, "Découvrir la vérité"), ".")); return; }
    if (!v.ouvert) { corps.append(h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, "Le vote n'est pas encore ouvert"), h("p", { class: "doux", style: { margin: 0 } }, `Il ouvre au dernier tour (tour ${vue.partie.nbTours}). Continuez l'enquête !`))); return; }
    const candidats = [...distribution(vue).values()].filter((p) => p.id !== vue.moi.personnage?.id);
    const just = h("textarea", { name: "justification", maxlength: LIMITES.justificationMax, rows: 4, placeholder: "Une à trois phrases : quels indices vous ont convaincu ?" }, v.monVote?.justification || "");
    const compteur = h("span", { class: "aide-champ", "aria-live": "polite" });
    const maj = () => { compteur.textContent = `${just.value.length} / ${LIMITES.justificationMax}`; };
    just.addEventListener("input", maj); maj();
    const form = h("form", {},
      h("fieldset", {}, h("legend", { class: "titre", style: { fontSize: "1.2rem" } }, `Qui a tué ${vue.partie.victime || "la victime"} ?`),
        candidats.map((p) => h("label", { class: "option-vote" }, h("input", { type: "radio", name: "coupable", value: p.id, checked: v.monVote?.coupable === p.id, required: true }),
          theme.portrait(p, { taille: 40 }), h("span", { class: "qui" }, h("b", {}, p.nom), h("span", {}, p.joueur ? `joué par ${p.joueur.pseudo}` : "joué par l'IA"))))),
      h("label", { class: "champ" }, h("span", {}, "Votre justification"), just, compteur),
      h("button", { class: "btn plein", type: "submit" }, v.monVote ? "Modifier mon vote" : "Voter"));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const coupable = form.elements.coupable.value;
      if (!coupable) { annonce("Choisissez un personnage.", "erreur"); return; }
      const b = form.querySelector("[type=submit]");
      b.disabled = true;
      try {
        await post(`/api/parties/${id}/vote`, { coupable, justification: just.value.trim() });
        annonce("Vote enregistré.");
        rendre(memoriserVue(await get(`/api/parties/${id}/etat`)));
      } catch (x) { annonce(texteErreur(x), "erreur"); b.disabled = false; }
    });
    corps.append(h("p", { class: "doux" }, `${v.votants ?? 0} vote${(v.votants ?? 0) > 1 ? "s" : ""} sur ${v.inscrits ?? "?"}${v.limite ? ` · clôture ${quand(v.limite)}` : ""}. ${vue.partie?.rythme === "hote" ? "La révélation s'ouvre dès que tout le monde a voté, ou quand l'hôte clôt le vote." : "La révélation s'ouvre à l'heure limite ou dès que tout le monde a voté."}`),
      v.monVote ? h("p", { class: "carte", role: "status" }, "Votre vote est enregistré ; vous pouvez le modifier jusqu'à la clôture.") : null,
      h("section", { class: "carte" }, form));
  };
  rendre(d.vue);
}
