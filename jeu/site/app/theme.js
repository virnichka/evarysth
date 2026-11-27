// Chargement du thème graphique (`plan.theme` de la vue joueur). Les écrans n'utilisent que l'interface du thème.
const charges = new Map();
const CONNUS = ["illustre"];

export async function chargerTheme(id = "illustre") {
  const nom = CONNUS.includes(id) ? id : "illustre";
  if (!charges.has(nom)) charges.set(nom, import(`../themes/${nom}/index.js`));
  const theme = await charges.get(nom);
  const lien = document.getElementById("css-theme");
  if (lien && lien.getAttribute("href") !== theme.feuilleDeStyle) lien.setAttribute("href", theme.feuilleDeStyle);
  return theme;
}
