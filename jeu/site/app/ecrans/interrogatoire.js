// Interrogatoire d'un personnage de l'IA : questions libres ou indice montré, dans la limite du contrat.
import { h, vider } from "../dom.js";
import { post } from "../api.js";
import { lien, annonce, texteErreur, icone } from "../ui.js";
import { chargerPartie, cadre, memoriserVue, distribution } from "./partie.js";
import { LIMITES } from "../../commun/contrat.js";

const SUGGESTIONS = ["Où étiez-vous hier soir ?", "Qu'avez-vous vu ou entendu ?", "Que pensiez-vous de la victime ?"];

function journalLocal(cle) {
  const lire = () => { try { return JSON.parse(sessionStorage.getItem(cle) || "[]"); } catch { return []; } };
  return { lire, ajouter: (m) => { const l = lire(); l.push(m); try { sessionStorage.setItem(cle, JSON.stringify(l)); } catch { /* plein */ } } };
}

export async function interrogatoire(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const { theme } = d;
  const { id, personnage } = ctx.params;

  const rendre = (vue) => {
    const c = distribution(vue).get(personnage) || { id: personnage, nom: personnage };
    const it = vue.moi.interrogatoire?.personnage === personnage ? vue.moi.interrogatoire : null;
    const fil = journalLocal(`jeu.interro.${id}.${personnage}.${vue.partie.tour}`);
    const accueil = sessionStorage.getItem(`jeu.accueil.${id}.${personnage}`);
    const corps = cadre(ctx, vue, { onglet: "plan", titre: `Interrogatoire` });
    const zoneFil = h("div", { class: "fil", "aria-live": "polite" });
    const dessinerFil = (attente) => {
      vider(zoneFil).append(
        accueil ? h("p", { class: "bulle eux replique" }, h("span", { class: "nom" }, c.nom), accueil) : null,
        fil.lire().map((m) => h("p", { class: ["bulle", m.moi ? "moi" : "eux", !m.moi && "replique"] }, m.moi ? null : h("span", { class: "nom" }, c.nom), m.texte)),
        attente ? h("p", { class: "bulle systeme" }, `${c.nom} réfléchit…`) : null);
      zoneFil.lastElementChild?.scrollIntoView({ block: "nearest" });
    };
    const restantes = it?.questionsRestantes ?? 0;

    const demander = async (corpsQ, affiche) => {
      fil.ajouter({ moi: true, texte: affiche });
      dessinerFil(true);
      for (const b of corps.querySelectorAll(".puce, .redaction button, .redaction input")) b.disabled = true;
      try {
        const r = await post(`/api/parties/${id}/questions`, { personnage, ...corpsQ });
        fil.ajouter({ moi: false, texte: r.reponse?.texte || "…" });
        if (r.reponse?.cede) annonce(`${c.nom} semble ébranlé…`);
        memoriserVue(r.vue);
        rendre(r.vue);
      } catch (x) {
        annonce(texteErreur(x), "erreur");
        rendre(vue);
      }
    };

    const champ = h("input", { name: "question", maxlength: LIMITES.questionMax, autocomplete: "off", placeholder: restantes ? "Posez votre question…" : "Plus de questions", disabled: !restantes, "aria-label": `Votre question à ${c.nom}` });
    const redaction = h("form", { class: "redaction" }, champ, h("button", { class: "btn", type: "submit", disabled: !restantes }, "Demander"));
    redaction.addEventListener("submit", (e) => {
      e.preventDefault();
      const t = champ.value.trim();
      if (t) demander({ texte: t }, t);
    });

    corps.append(
      h("div", { class: "piece-entete" }, lien(`/partie/${id}/plan`, { class: "btn discret petit" }, icone("retour"), "Plan"),
        h("span", { class: "pastille", role: "status" }, it ? `Questions : ${restantes} sur ${LIMITES.questionsParInterrogatoire}` : "Interrogatoire terminé")),
      h("div", { class: "interlocuteur carte" }, theme.portrait(c, { taille: 72, etiquette: `Portrait de ${c.nom}` }),
        h("div", {}, h("h2", { style: { margin: 0 } }, c.nom), h("p", { class: "doux", style: { margin: 0 } }, c.presentation || ""))),
      zoneFil,
      it && restantes ? [
        h("div", { class: "puces", role: "group", "aria-label": "Questions suggérées" }, SUGGESTIONS.map((q) => h("button", { type: "button", class: "puce", onclick: () => demander({ texte: q }, q) }, q))),
        vue.indices?.length ? h("div", { class: "puces", role: "group", "aria-label": "Montrer un indice" }, h("span", { class: "doux petit", style: { alignSelf: "center" } }, "Montrer :"),
          vue.indices.map((i) => h("button", { type: "button", class: "puce indice", onclick: () => demander({ indice: i.id }, `(Vous montrez : ${i.nom})`) }, i.nom))) : null,
        redaction]
        : h("p", { class: "carte doux" }, it ? "Plus de questions pour cet interrogatoire. Revenez avec de nouveaux indices." : "Cet interrogatoire est clos (fin du tour ou déplacement). Interroger de nouveau coûte 1 action, depuis le plan."));
    dessinerFil(false);
  };
  rendre(d.vue);
}
