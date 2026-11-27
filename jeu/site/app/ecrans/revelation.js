// Révélation, par crime : coupable et votes ; commentaire du maître du jeu, chronologie rejouée sur le plan (un crime à la
// fois), récapitulatifs, titres.
import { h, vider, mouvementReduit } from "../dom.js";
import { get } from "../api.js";
import { blocErreur, chargement } from "../ui.js";
import { chargerPartie, cadre, distribution } from "./partie.js";

export async function revelation(ctx) {
  const d = await chargerPartie(ctx);
  if (!d) return;
  const { theme, vue } = d;
  const id = ctx.params.id;
  const corps = cadre(ctx, vue, { titre: "La vérité" });
  corps.append(chargement("Le maître du jeu rassemble les invités…"));
  let r;
  try { r = await get(`/api/parties/${id}/revelation`); }
  catch (e) {
    vider(corps).append(e.statut === 403 ? h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, "Patience…"), h("p", { style: { margin: 0 } }, "La révélation s'ouvre à la fin du vote.")) : blocErreur(e, ctx.recharger));
    return;
  }
  if (!ctx.actuel()) return;
  const dist = distribution(vue);
  const nom = (pid) => dist.get(pid)?.nom || pid || "—";
  // Une révélation sans `crimes` (forme à un crime) devient un crime unique.
  const crimes = r.crimes?.length ? r.crimes : [{ id: null, nom: null, question: null, coupable: r.coupable, chronologie: r.chronologie, votes: r.votes }];
  const plusieurs = crimes.length > 1;
  const tousVotes = crimes.flatMap((x) => x.votes || []);
  const pseudo = (cid) => tousVotes.find((v) => v.compteId === cid)?.pseudo || [...dist.values()].find((p) => p.joueur?.compteId === cid)?.joueur?.pseudo || (cid === vue.moi.compteId ? vue.moi.pseudo : "?");
  const coupableDe = (cr) => {
    const c = typeof cr.coupable === "object" && cr.coupable ? cr.coupable : { id: cr.coupable };
    const p = { ...(dist.get(c.id) || { id: c.id }), nom: c.nom || nom(c.id) };
    if (!p.joueur && c.compteId) p.joueur = { compteId: c.compteId, pseudo: pseudo(c.compteId) };
    return { c, p };
  };

  // Chronologie rejouée (crime choisi) : à l'étape k, chaque personnage est dans le dernier lieu cité jusqu'à k.
  let chrono = [];
  const zonePlan = h("div");
  const legende = h("p", { class: "legende-chrono recit", "aria-live": "polite" });
  const zoneBoutons = h("div", { class: "chrono-boutons", role: "group", "aria-label": "Étapes de la chronologie" });
  let boutons = [];
  let courant = 0, minuterie = null;
  const choixCrime = crimes.map((cr, k) => h("button", { type: "button", "aria-pressed": "false", onclick: () => { arreter(); choisirCrime(k); } }, cr.nom || `Crime ${k + 1}`));
  const choisirCrime = (k) => {
    chrono = crimes[k].chronologie || [];
    boutons = chrono.map((c, i) => h("button", { type: "button", "aria-pressed": "false", onclick: () => { arreter(); etape(i); } }, c.heure));
    vider(zoneBoutons).append(...boutons);
    choixCrime.forEach((b, i) => b.setAttribute("aria-pressed", String(i === k)));
    if (chrono.length) etape(0); else { vider(zonePlan); legende.textContent = ""; }
  };
  const etape = (k) => {
    courant = k;
    const lieux = new Map();
    for (const c of chrono.slice(0, k + 1)) if (c.personnage && c.lieu) lieux.set(c.personnage, c.lieu);
    const pions = [...lieux].map(([pid, lieu]) => ({ ...(dist.get(pid) || { id: pid, nom: nom(pid) }), lieu, joueur: dist.get(pid)?.joueur || null, moi: pid === chrono[k].personnage }));
    const plan = { ...vue.plan, lieux: vue.plan.lieux.map((l) => ({ ...l, explore: true, verrouille: false })) };
    vider(zonePlan).append(theme.dessinerPlan(plan, { pions, ici: chrono[k].lieu, ambiance: "nuit", cle: `revelation-${id}`, etiquette: `Plan à ${chrono[k].heure} : ${chrono[k].fait}` }));
    legende.textContent = `${chrono[k].heure}${chrono[k].nomLieu ? `, ${chrono[k].nomLieu}` : ""} — ${chrono[k].fait}`;
    boutons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === k)));
  };
  const lecture = h("button", { type: "button", class: "btn discret petit" }, "Lecture");
  const arreter = () => { clearInterval(minuterie); minuterie = null; lecture.textContent = "Lecture"; };
  lecture.addEventListener("click", () => {
    if (minuterie) return arreter();
    if (courant >= chrono.length - 1) etape(0);
    lecture.textContent = "Pause";
    minuterie = setInterval(() => { if (courant >= chrono.length - 1) arreter(); else etape(courant + 1); }, mouvementReduit() ? 3500 : 2400);
  });
  ctx.quitter(arreter);

  const titreDe = (cid) => (r.titres || []).filter((t) => t.compteId === cid).map((t) => t.nom);
  const verdict = (cr) => {
    const { c, p } = coupableDe(cr);
    return h("section", { class: "carte verdict" },
      plusieurs ? h("h2", { class: "question-verdict" }, cr.question) : null,
      h("p", { class: "doux", style: { margin: 0, textTransform: "uppercase", letterSpacing: ".12em", fontSize: ".75rem" } }, "Le coupable était"),
      theme.portrait(p, { taille: plusieurs ? 72 : 96, etiquette: `Portrait de ${p.nom}` }),
      h(plusieurs ? "h3" : "h2", {}, p.nom), p.joueur ? h("p", { class: "doux" }, `joué par ${p.joueur.pseudo}`) : null,
      c.mobile ? h("p", { class: "recit", style: { textAlign: "left" } }, h("b", {}, "Mobile : "), c.mobile) : null,
      c.modeOperatoire ? h("p", { class: "recit", style: { textAlign: "left", margin: 0 } }, h("b", {}, "Comment : "), c.modeOperatoire) : null);
  };
  const votes = (cr) => h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, plusieurs ? `Les votes : ${cr.nom}` : "Les votes"),
    h("table", { class: "tableau" }, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Joueur"), h("th", { scope: "col" }, "Accusé"), h("th", { scope: "col" }, "Note"))),
      h("tbody", {}, (cr.votes || []).map((v) => h("tr", {},
        h("td", {}, h("b", {}, v.pseudo), v.justification ? h("span", { class: "doux petit recit", style: { display: "block" } }, `« ${v.justification} »`) : null),
        h("td", { class: v.juste ? "juste" : "faux" }, v.coupable ? `${nom(v.coupable)}${v.juste ? " ✓" : ""}` : "N'a pas voté"),
        h("td", {}, v.note != null ? `${v.note}/5` : "—"))))));
  const avecChrono = crimes.some((cr) => cr.chronologie?.length);
  vider(corps).append(
    ...crimes.map(verdict),
    r.commentaire ? h("section", { class: "carte parchemin" }, h("p", { class: "origine petit", style: { margin: "6px 0 4px", textTransform: "uppercase", letterSpacing: ".1em", opacity: ".7" } }, "Le maître du jeu"), h("p", { class: "recit", style: { margin: 0 } }, r.commentaire)) : null,
    ...crimes.map(votes),
    avecChrono ? h("section", { class: "carte" }, h("div", { class: "entre" }, h("h2", { style: { margin: 0 } }, plusieurs ? "Les faits, rejoués" : "La nuit du crime, rejouée"), lecture),
      plusieurs ? h("div", { class: "chrono-boutons choix-crime", role: "group", "aria-label": "Crime à rejouer" }, choixCrime) : null,
      zoneBoutons, zonePlan, legende) : null,
    r.titres?.length ? h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, "Titres décernés"),
      h("div", { class: "titres" }, r.titres.map((t) => h("div", { class: "carte plate" }, h("b", { class: "titre", style: { display: "block" } }, t.nom), h("span", { class: "doux" }, pseudo(t.compteId)))))) : null,
    r.scores?.length || r.recaps?.length ? h("section", { class: "carte" }, h("h2", { style: { marginTop: 0 } }, "Récapitulatif"),
      h("table", { class: "tableau" }, h("thead", {}, h("tr", {}, ["Joueur", "Score", "Actions", "Indices", "A parlé avec"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", {}, (r.scores || crimes[0].votes || []).map((x) => {
          const cid = x.compteId, s = r.scores?.find((y) => y.compteId === cid), rc = r.recaps?.find((y) => y.compteId === cid);
          return h("tr", {}, h("td", {}, h("b", {}, pseudo(cid)), titreDe(cid).length ? h("span", { class: "doux petit", style: { display: "block" } }, titreDe(cid).join(", ")) : null),
            h("td", {}, s ? String(s.total) : "—"), h("td", {}, rc ? String(rc.actions?.length ?? rc.actions) : "—"), h("td", {}, rc ? String(rc.indices?.length ?? rc.indices) : "—"),
            h("td", {}, rc?.echanges?.length ? rc.echanges.map(pseudo).join(", ") : "—"));
        })))) : null);
  if (avecChrono) choisirCrime(Math.max(0, crimes.findIndex((cr) => cr.chronologie?.length)));
}
