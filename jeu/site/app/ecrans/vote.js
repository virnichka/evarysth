// Vote : pour chaque crime, désigner un coupable et justifier (modifiable jusqu'à l'heure limite).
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
    // Une question par crime (`vote.crimes`) ; une API sans `crimes` reçoit la forme à un crime.
    const crimes = v.crimes?.length ? v.crimes : [{ id: null, question: `Qui a tué ${vue.partie.victime || "la victime"} ?` }];
    const plusieurs = crimes.length > 1;
    const reponse = (c) => (c.id && v.monVote?.crimes?.[c.id]) || (c.id === crimes[0].id ? v.monVote : null) || {};
    const blocs = crimes.map((c, k) => {
      const cle = c.id || "unique";
      const just = h("textarea", { name: `justification-${cle}`, maxlength: LIMITES.justificationMax, rows: 3, placeholder: "Une à trois phrases : quels indices vous ont convaincu ?" }, reponse(c).justification || "");
      const compteur = h("span", { class: "aide-champ", "aria-live": "polite" });
      const maj = () => { compteur.textContent = `${just.value.length} / ${LIMITES.justificationMax}`; };
      just.addEventListener("input", maj); maj();
      const bloc = h("fieldset", { class: "question-vote" },
        h("legend", { class: "titre", style: { fontSize: "1.2rem" } }, plusieurs ? h("span", { class: "doux numero-question" }, `Question ${k + 1} sur ${crimes.length}`) : null, c.question),
        candidats.map((p) => h("label", { class: "option-vote" }, h("input", { type: "radio", name: `coupable-${cle}`, value: p.id, checked: reponse(c).coupable === p.id, required: true }),
          theme.portrait(p, { taille: 40 }), h("span", { class: "qui" }, h("b", {}, p.nom), h("span", {}, p.joueur ? `joué par ${p.joueur.pseudo}` : "joué par l'IA")))),
        h("label", { class: "champ" }, h("span", {}, "Votre justification"), just, compteur));
      return { c, cle, bloc, just };
    });
    const form = h("form", {}, blocs.map((b) => b.bloc),
      h("button", { class: "btn plein", type: "submit" }, v.monVote ? "Modifier mon vote" : "Voter"));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const reponses = {};
      for (const b of blocs) {
        const coupable = form.elements[`coupable-${b.cle}`].value;
        if (!coupable) { annonce(plusieurs ? `Choisissez un personnage : « ${b.c.question} »` : "Choisissez un personnage.", "erreur"); return; }
        reponses[b.c.id] = { coupable, justification: b.just.value.trim() };
      }
      const bouton = form.querySelector("[type=submit]");
      bouton.disabled = true;
      try {
        await post(`/api/parties/${id}/vote`, crimes[0].id ? { crimes: reponses } : reponses[null]);
        annonce("Vote enregistré.");
        rendre(memoriserVue(await get(`/api/parties/${id}/etat`)));
      } catch (x) { annonce(texteErreur(x), "erreur"); bouton.disabled = false; }
    });
    corps.append(h("p", { class: "doux" }, `${v.votants ?? 0} vote${(v.votants ?? 0) > 1 ? "s" : ""} sur ${v.inscrits ?? "?"}${v.limite ? ` · clôture ${quand(v.limite)}` : ""}. ${vue.partie?.rythme === "hote" ? "La révélation s'ouvre dès que tout le monde a voté, ou quand l'hôte clôt le vote." : "La révélation s'ouvre à l'heure limite ou dès que tout le monde a voté."}`),
      v.monVote ? h("p", { class: "carte", role: "status" }, "Votre vote est enregistré ; vous pouvez le modifier jusqu'à la clôture.") : null,
      h("section", { class: "carte" }, form));
  };
  rendre(d.vue);
}
