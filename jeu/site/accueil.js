// Page d'attente : état du serveur (/api/sante).
const el = document.getElementById("etat");
const dire = (etat, texte) => { el.dataset.etat = etat; el.lastElementChild.textContent = texte; };
fetch("/api/sante", { cache: "no-store" })
  .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
  .then((s) => dire(s.ok && s.base === "ok" ? "ok" : "ko", s.ok && s.base === "ok" ? "Serveur : en ligne" : "Serveur : base indisponible"))
  .catch(() => dire("ko", "Serveur : injoignable"));
