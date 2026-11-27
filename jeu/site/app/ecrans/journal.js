// Journal : récit de chaque tour pour ce joueur, événements, messages de personnages ; alerte e-mail de la partie.
import { h, vider } from "../dom.js";
import { get, patch } from "../api.js";
import { annonce, texteErreur, chargement } from "../ui.js";
import { chargerPartie, cadre, distribution } from "./partie.js";

export async function journal(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const { vue } = d;
  const id = ctx.params.id;
  const corps = cadre(ctx, vue, { titre: "Journal" });
  const zone = h("div", {}, chargement());
  const caseEmail = h("input", { type: "checkbox", checked: ctx.compte?.reglages?.emailRecit ?? true });
  caseEmail.addEventListener("change", async () => {
    try { await patch(`/api/parties/${id}/alertes`, { email: caseEmail.checked }); annonce("Alerte enregistrée pour cette partie."); }
    catch (x) { caseEmail.checked = !caseEmail.checked; annonce(texteErreur(x), "erreur"); }
  });
  corps.append(zone, h("section", { class: "carte" }, h("label", { class: "interrupteur" },
    h("span", {}, h("b", {}, "Recevoir le récit de chaque tour par e-mail"), h("span", { class: "doux petit", style: { display: "block" } }, "Pour cette partie seulement.")), caseEmail)));
  let tours, alertes;
  try { ({ tours, alertes } = await get(`/api/parties/${id}/journal`)); }
  catch (e) {
    vider(zone).append(h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, e.bientot ? "Le journal arrive bientôt" : "Journal indisponible"),
      h("p", { class: "doux", style: { margin: 0 } }, e.bientot ? "Les récits de chaque tour s'afficheront ici." : texteErreur(e))));
    return;
  }
  if (!ctx.actuel()) return;
  if (typeof alertes?.email === "boolean") caseEmail.checked = alertes.email;
  const dist = distribution(vue);
  vider(zone).append(tours.length ? [...tours].reverse().map((t) => h("article", { class: "carte tour-journal" },
    h("p", { class: "origine petit doux", style: { margin: "0 0 4px", textTransform: "uppercase", letterSpacing: ".08em" } }, t.tour === 0 ? "Prologue" : `Tour ${t.tour}`),
    h("p", { class: "recit", style: { fontSize: "1.06rem" } }, t.recit),
    t.evenements?.length ? h("ul", {}, t.evenements.map((e) => h("li", {}, typeof e === "string" ? e : e.texte))) : null,
    (t.messagesDePersonnages || []).map((m) => h("blockquote", { class: "carte plate", style: { margin: "8px 0 0", background: "var(--carte-2)", borderLeft: "3px solid var(--vin)" } },
      h("b", {}, m.nom || dist.get(m.de)?.nom || m.de || "Un personnage"), " : ", m.texte))))
    : h("p", { class: "carte doux" }, "Le premier récit arrivera à la fin du tour."));
}
