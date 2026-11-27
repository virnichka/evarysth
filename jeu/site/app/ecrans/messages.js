// Messages privés entre joueurs (gratuits) : liste des conversations, puis un fil avec un joueur.
import { h, vider, quand } from "../dom.js";
import { get, post } from "../api.js";
import { lien, annonce, texteErreur, icone, blocErreur } from "../ui.js";
import { chargerPartie, cadre, distribution, memoriserVue } from "./partie.js";
import { LIMITES } from "../../commun/contrat.js";

export async function messages(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const { theme, vue } = d;
  const id = ctx.params.id;
  const corps = cadre(ctx, vue, { onglet: "messages", titre: "Messages" });
  const dist = distribution(vue);
  const zone = h("div");
  corps.append(h("p", { class: "doux" }, "Écrire aux autres joueurs ne coûte aucune action. Ni l'hôte ni l'IA ne lisent ces messages."), zone);
  const charger = async () => {
    let r;
    try { r = await get(`/api/parties/${id}/messages`); }
    catch (e) { vider(zone).append(blocErreur(e)); return; }
    if (!ctx.actuel()) return;
    const convs = r.conversations?.length ? r.conversations
      : [...dist.values()].filter((p) => p.joueur && p.joueur.compteId !== vue.moi.compteId).map((p) => ({ compteId: p.joueur.compteId, pseudo: p.joueur.pseudo, personnage: p.id }));
    vider(zone).append(convs.length ? h("ul", { class: "liste carte" }, convs.map((c) => {
      const p = c.personnage ? dist.get(c.personnage) : [...dist.values()].find((x) => x.joueur?.compteId === c.compteId);
      return h("li", {}, lien(`/partie/${id}/messages/${encodeURIComponent(c.compteId)}`, { class: "ligne" },
        theme.portrait(p || { id: c.compteId }, { taille: 44 }),
        h("div", { class: "ligne-texte" }, h("b", {}, `${c.pseudo}${p ? ` · ${p.nom}` : ""}`),
          h("span", {}, c.dernier ? `${c.dernier.deMoi ? "Vous : " : ""}${c.dernier.texte}`.slice(0, 80) : "Aucun message")),
        c.nonLus ? h("span", { class: "badge" }, String(c.nonLus)) : null));
    })) : h("p", { class: "carte doux" }, "Vous êtes seul dans cette partie."));
  };
  await charger();
  const t = setInterval(() => { if (!document.hidden) charger(); }, 15000);
  ctx.quitter(() => clearInterval(t));
}

export async function conversation(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const { theme } = d;
  let { vue } = d;
  const { id, avec } = ctx.params;
  const p = [...distribution(vue).values()].find((x) => x.joueur?.compteId === avec);
  const pseudo = p?.joueur?.pseudo || "Joueur";
  const corps = cadre(ctx, vue, { onglet: "messages", titre: pseudo });
  const fil = h("div", { class: "fil", "aria-live": "polite", "aria-label": `Conversation avec ${pseudo}` });
  const champ = h("textarea", { rows: 1, maxlength: LIMITES.messageMax, placeholder: `Écrire à ${pseudo}…`, "aria-label": `Message à ${pseudo}` });
  const form = h("form", { class: "redaction" }, champ, h("button", { class: "btn", type: "submit" }, "Envoyer"));
  champ.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  corps.append(
    h("div", { class: "piece-entete" }, lien(`/partie/${id}/messages`, { class: "btn discret petit" }, icone("retour"), "Conversations")),
    h("div", { class: "interlocuteur carte" }, theme.portrait(p || { id: avec }, { taille: 52 }),
      h("div", {}, h("h2", { style: { margin: 0 } }, pseudo), h("p", { class: "doux", style: { margin: 0 } }, p ? `joue ${p.nom}` : ""))),
    fil, form);

  let n = -1;
  const charger = async () => {
    let r;
    try { r = await get(`/api/parties/${id}/messages?avec=${encodeURIComponent(avec)}`); }
    catch (e) { vider(fil).append(h("p", { class: "bulle systeme" }, texteErreur(e))); return; }
    if (!ctx.actuel() || r.messages.length === n) return;
    n = r.messages.length;
    vider(fil).append(r.messages.length ? r.messages.map((m) => {
      const moi = m.de === vue.moi.compteId;
      return h("p", { class: ["bulle", moi ? "moi" : "eux"] }, m.texte, m.le ? h("small", {}, quand(m.le)) : null);
    }) : h("p", { class: "bulle systeme" }, "Aucun message. Une alliance, un bluff, un échange d'indices ?"));
    fil.lastElementChild?.scrollIntoView({ block: "nearest" });
    if (vue.messagesNonLus) { try { vue = memoriserVue(await get(`/api/parties/${id}/etat`)); } catch { /* sans gravité */ } }
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const texte = champ.value.trim();
    if (!texte) return;
    const b = form.querySelector("button");
    b.disabled = true;
    try { await post(`/api/parties/${id}/messages`, { a: avec, texte }); champ.value = ""; await charger(); }
    catch (x) { annonce(texteErreur(x), "erreur"); }
    finally { b.disabled = false; champ.focus(); }
  });
  await charger();
  const t = setInterval(() => { if (!document.hidden) charger(); }, 5000);
  ctx.quitter(() => clearInterval(t));
}
