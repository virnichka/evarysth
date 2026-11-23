/* Evarysth — catalogue (données de démo)
   Chaque produit : une version standard (3 tailles) et une version sur-mesure (cotes en mm). */
window.EVARYSTH = window.EVARYSTH || {};

EVARYSTH.universes = [
  { id: "balcon", code: "01", name: "Balcon & Extérieur", short: "Balcon",
    pitch: "Tout se clipse sur votre garde-corps. Zéro trou, zéro souci avec le propriétaire." },
  { id: "bureau", code: "02", name: "Bureau, Tech & Auto", short: "Bureau",
    pitch: "Câbles, casques, affaires de voiture : chaque chose à sa place, à portée de main." },
  { id: "meubles", code: "03", name: "Meubles & Rangement", short: "Meubles",
    pitch: "Les petites pièces qui manquaient à vos meubles du commerce." },
  { id: "deco", code: "04", name: "Déco & Objets", short: "Déco",
    pitch: "Des pièces à exposer, imprimées à la taille de votre étagère." }
];

/* Matières d'impression : chaque produit en désigne une (champ matiere).
   jeu (mm) : jeu d'ajustement de la matière, appliqué par le modèle 3D à chaque cote fonctionnelle
   (pièce qui entre dans un trou du client : cote − jeu ; pièce qui entoure un objet du client : cote + jeu).
   Il ne change ni la cote saisie par le client ni le prix. */
EVARYSTH.matieres = {
  pa12: { label: "Nylon PA12", court: "PA12", filiere: "externe", jeu: 0.3, densite: 1.01, eurKg: 60, echec: 0.15, perk: ["Très résistant", "Nylon industriel"],
    desc: "Nylon PA12, imprimé en 3D industrielle : léger, très résistant aux chocs, à l'humidité et aux UV." },
  petg: { label: "PETG", court: "PETG", filiere: "atelier", jeu: 0.3, densite: 1.27, eurKg: 25, echec: 0.05, perk: ["Robuste", "Peu cassant"],
    desc: "PETG, le plastique des bouteilles en version technique : solide, un peu souple plutôt que cassant, et peu sensible à l'humidité." },
  asa: { label: "ASA", court: "ASA", filiere: "externe", jeu: 0.3, densite: 1.07, eurKg: 30, echec: 0.15, perk: ["Tient dehors", "Résiste aux UV"],
    desc: "ASA, un plastique pensé pour l'extérieur : il encaisse le soleil, la pluie et le gel sans jaunir ni devenir cassant." },
  pla: { label: "PLA", court: "PLA", filiere: "atelier", jeu: 0.2, densite: 1.24, eurKg: 25, echec: 0.05, perk: ["Rigide", "Fini net"],
    desc: "PLA, un plastique d'origine végétale : rigide, au rendu net et précis. Il craint la forte chaleur (au-delà de 50 °C environ) : évitez la plage arrière d'une voiture en plein été." },
  pacf: { label: "Nylon carbone (PA-CF)", court: "PA-CF", filiere: "externe", jeu: 0.25, densite: 1.12, eurKg: 70, echec: 0.15, perk: ["Très rigide", "Nylon + carbone"],
    desc: "Nylon chargé de fibres de carbone : très rigide et stable, avec un toucher mat légèrement minéral. Il supporte bien la chaleur et les chocs." }
};
/* densite (g/cm³), eurKg (€/kg de filament), echec (pièces ratées), filiere (« atelier » : matière
   avec profil de tranchage ; « externe » : sans profil, même calcul, prix marqué « provisoire » dans le rapport et /admin) : prix (assets/js/prix.js, docs/prix.md) */
/* Matière affichée du produit : erreur explicite si elle manque ou est inconnue (aucune matière par défaut) */
EVARYSTH.matiere = p => {
  const m = p && EVARYSTH.matieres[p.matiere];
  if (!m) throw new Error(`Matière ${p && p.matiere ? `« ${p.matiere} » inconnue` : "absente"} pour ${p ? p.id : "un produit absent"}`);
  return m;
};
/* Jeu d'ajustement (mm) de la matière imprimée : celle de la fiche d'impression, sinon celle du produit */
EVARYSTH.jeu = p => (EVARYSTH.matieres[p && p.impression && p.impression.matiere] || EVARYSTH.matiere(p)).jeu;

/* Petites fabriques pour garder le catalogue lisible */
/* Tailles standard : [libellé, indication, cotes] ; simple préréglage des cotes, prix calculé comme le sur-mesure (prix.js).
   Coefficient valeur facultatif d'un produit : champ valeur (1 par défaut, docs/prix.md). */
const sizes = (label, opts) => ({ label, options: opts.map(([l, hint, values]) => ({ label: l, hint, values })) });
const param = (key, label, min, max, def, step = 1) => ({ key, label, min, max, step, def });
/* Paramètre « compte » (nombre entier d'éléments, boutons au lieu du curseur, sans mm) :
   { ...param("a", "Chargeurs", 1, 2, 1), type: "compte", unite: ["chargeur", "chargeurs"] } (min, max, def entiers, pas 1) */
/* Paramètre « choix » (une option dans une liste, sans mm ; valeur = id de l'option, chaîne) :
   choix("a", "Chargeur de montre", [["apple", "Apple Watch"], ["galaxy", "Galaxy Watch"]], "apple") (défaut : 1re option).
   Ajouter une option = une entrée ici + sa forme dans le modèle 3D (README, « Paramètre choix »). */
const choix = (key, label, options, def = options[0][0]) =>
  ({ key, label, type: "choix", options: options.map(([id, l]) => ({ id, label: l })), def });

/* Fiche d'impression (champ impression, contrôlée par tools/lib/impression.mjs et les tests de tools/test/) :
   orientation = rotation propre (lignes, déterminant +1) du repère du modèle (Y vers le haut, comme l'aperçu)
   vers le plateau (Z vers le haut) ; pieces : orientation propre à une pièce, par volume décroissant ;
   parPlateau = exemplaires complets par plateau (Bambu Lab, 256 × 256 mm) aux cotes par défaut. */
const POSE = {
  debout: [[1, 0, 0], [0, 0, -1], [0, 1, 0]],     // comme l'aperçu (Y → Z)
  retourne: [[1, 0, 0], [0, 0, 1], [0, -1, 0]],   // tête en bas (Y → −Z)
  aPlat: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],       // profil extrudé selon Z, couché à plat (Z → Z)
  surLeCote: [[0, 0, -1], [0, 1, 0], [1, 0, 0]],   // X → Z
  enDiagonale: [[Math.SQRT1_2, -Math.SQRT1_2, 0], [Math.SQRT1_2, Math.SQRT1_2, 0], [0, 0, 1]]  // à plat (Z → Z), tourné de 45° : pièces plus longues que le plateau
};

/* shape : illustration utilisée (voir app.js) · popular : mis en avant sur l'accueil */
EVARYSTH.products = [
  /* ---------- 01 · Balcon & Extérieur ---------- */
  {
    id: "crochet-balcon", universe: "balcon", matiere: "asa", shape: "hook", model: "crochet-balcon", popular: true,
    name: "Crochet de balcon",
    tagline: "Pour suspendre lanterne, plante ou serviette.",
    desc: "Glissez-le sur la main courante, suspendez. Résiste aux UV et à la pluie.",
    variants: sizes("Épaisseur de main courante", [["S", "≤ 35 mm", { a: 30 }], ["M", "≤ 55 mm", { a: 50 }], ["L", "≤ 75 mm", { a: 70 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "terracotta", label: "Terracotta", hex: "#c0643f", roughness: 0.7 },
      { id: "rose", label: "Rose poudré", hex: "#dca8a4", roughness: 0.62 }
    ],
    impression: { matiere: "asa", orientation: POSE.aPlat, supports: false, parPlateau: 4,
      remarques: "Couché sur le flanc : le crochet garde ses fibres dans le sens de l'effort." },
    custom: { params: [param("a", "Épaisseur de main courante", 15, 100, 42)] }
  },
  {
    id: "tablette-rambarde", universe: "balcon", matiere: "asa", shape: "bracket", model: "tablette-rambarde", popular: true,
    name: "Tablette café de balcon",
    tagline: "Une petite table pour le café, posée sur la rambarde.",
    desc: "Une tablette qui se cale sur le garde-corps : la place d'une tasse, d'un verre et d'un téléphone, sans rien percer.",
    variants: sizes("Épaisseur de rambarde", [["Fine", "20–40 mm", { a: 30, b: 220 }], ["Moyenne", "40–60 mm", { a: 50, b: 220 }], ["Large", "60–80 mm", { a: 70, b: 220 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "blanc", label: "Blanc", hex: "#ecebe6", roughness: 0.6 },
      { id: "rose", label: "Rose poudré", hex: "#dca8a4", roughness: 0.62 }
    ],
    impression: { matiere: "asa", orientation: POSE.retourne, supports: false, parPlateau: 1,
      remarques: "Tablette contre le plateau, ouverture du U vers le haut." },
    custom: { params: [param("a", "Épaisseur de la rambarde", 15, 100, 45), param("b", "Largeur de la tablette", 160, 250, 220, 10)] }
  },

  /* ---------- 02 · Bureau & Tech ---------- */
  {
    id: "passe-cable", universe: "bureau", matiere: "pla", shape: "ring", model: "passe-cable", popular: true,
    name: "Passe-câble de bureau",
    tagline: "Un trou propre pour faire passer les câbles.",
    desc: "S'emboîte dans le trou du plateau et cache ses bords. Le couvercle s'ouvre juste assez pour les câbles.",
    variants: sizes("Diamètre du trou", [["Ø 50", "petit", { a: 50 }], ["Ø 60", "standard", { a: 60 }], ["Ø 80", "grand", { a: 80 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "marine", label: "Bleu nuit", hex: "#2e3e5c", roughness: 0.65 },
      { id: "gris", label: "Gris béton", hex: "#8a8c8e", roughness: 0.7 }
    ],
    impression: { matiere: "pla", orientation: POSE.retourne, supports: false, parPlateau: 5,
      remarques: "Deux pièces : la bague, collerette contre le plateau (l'épaulement intérieur de 1,5 mm passe sans support), et le couvercle, imprimé à part, à plat." },
    custom: { params: [param("a", "Diamètre du trou", 30, 100, 60)] }
  },
  {
    id: "crochet-appui-tete", universe: "bureau", matiere: "asa", shape: "hook", model: "crochet-appui-tete",
    name: "Crochet d'appui-tête multifonction",
    tagline: "La tablette, le sac et la gourde rangés derrière le siège avant.",
    desc: "Une plaque fine qui pend contre le dos du siège avant, tenue par un œillet enfilé sur une tige de l'appui-tête : on sort l'appui-tête, on passe l'œillet, on le remet. Deux petits crochets reçoivent la tranche d'une tablette, deux grands crochets en bas portent un sac, un cabas ou une gourde à mousqueton. Réglez le diamètre de la tige, l'épaisseur de votre tablette et la distance entre la tige et le dos du siège.",
    variants: sizes("Épaisseur de la tablette", [["Fine", "tablette nue, 9 mm", { a: 14, b: 9, c: 35 }], ["Standard", "avec coque, 15 mm", { a: 14, b: 15, c: 35 }], ["Large", "coque épaisse, 20 mm", { a: 14, b: 20, c: 35 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "gris", label: "Gris béton", hex: "#8a8c8e", roughness: 0.7 },
      { id: "moka", label: "Moka", hex: "#5b4034", roughness: 0.6 }
    ],
    impression: { matiere: "asa", orientation: POSE.retourne, supports: true, parPlateau: 6,
      remarques: "Tête en bas, languette à œillet contre le plateau (comme le modèle d'origine) ; supports sous les crochets." },
    custom: {
      astuce: "Un pied à coulisse ou un réglet gradué suffit : le guide explique chaque cote.",
      outil: "Un pied à coulisse, ou un réglet gradué en millimètres. Sans pied à coulisse, une bande de papier suffit pour la tige (cote A).",
      params: [
        { ...param("a", "Diamètre de la tige d'appui-tête", 10, 20, 14), court: "tige Ø",
          aide: "Remontez l'appui-tête au maximum pour dégager une tige et mesurez son diamètre au pied à coulisse. Sans pied à coulisse : enroulez une bande de papier autour de la tige, marquez le recouvrement, mesurez la longueur à plat et divisez par 3,14 (44 mm → 14 mm).",
          schema: `<svg viewBox="0 0 160 110"><rect x="44" y="6" width="72" height="30" rx="10"/><path d="M74 36v62M86 36v62M20 98h120"/><path class="cote" d="M74 56v12M86 56v12M54 62h20M106 62H86M69 59l5 3-5 3M91 59l-5 3 5 3"/><text x="118" y="67">A</text></svg>` },
        { ...param("b", "Épaisseur de la tablette", 6, 22, 15), court: "tablette",
          aide: "Mesurez la tablette telle que vous l'utiliserez, coque comprise, sur la tranche qui se pose dans les petits crochets : de la face avant à la face arrière, à l'endroit le plus épais de cette tranche." ,
          schema: `<svg viewBox="0 0 160 110"><rect x="10" y="44" width="116" height="20" rx="6"/><path class="ghost" d="M18 50h100"/><path class="cote" d="M126 44h20M126 64h20M140 28v16M140 80V64M137 39l3 5 3-5M137 69l3-5 3 5"/><text x="134" y="100">B</text></svg>` },
        { ...param("c", "Distance tige – dos du siège", 25, 55, 35), court: "distance",
          aide: "Appui-tête en place, mesurez à l'horizontale, en haut du dossier : du milieu de la tige jusqu'à la face arrière du dossier, celle que voient les passagers arrière. Une règle posée à plat sur le haut du dossier aide à viser.",
          schema: `<svg viewBox="0 0 160 110"><rect x="30" y="6" width="56" height="24" rx="10"/><path d="M55 30v22M61 30v22"/><rect x="34" y="52" width="66" height="54" rx="8"/><path class="ghost" d="M58 50h46v44"/><path class="cote" d="M100 34v18M58 40h42M63 37l-5 3 5 3M95 37l5 3-5 3"/><text x="110" y="45">C</text></svg>` }
      ]
    },
    photos: [
      { src: "assets/photos/crochet-appui-tete/1.webp", alt: "Tablette posée sur les petits crochets derrière un siège avant, un sac et une gourde suspendus aux grands crochets" },
      { src: "assets/photos/crochet-appui-tete/2.webp", alt: "Gros plan des grands crochets : sangle de sac et mousqueton de gourde", pos: "50% 40%" }
    ],
    photosNote: "Photos d'illustration : modèle proche, la fixation et les détails diffèrent de la pièce livrée"
  },
  {
    id: "crochet-appui-tete-double", universe: "bureau", matiere: "asa", shape: "hook", model: "crochet-appui-tete-double",
    name: "Crochet d'appui-tête à deux tiges",
    tagline: "Se pose sur les deux tiges, sans sortir l'appui-tête.",
    desc: "Une plaque fine qui pend contre le dos du siège avant, tenue par une barre posée sur le haut du dossier : ses deux extrémités relevées enserrent les deux tiges de l'appui-tête, sans rien démonter. Deux petits crochets reçoivent la tranche d'une tablette, deux grands crochets en bas portent un sac, un cabas ou une gourde à mousqueton. Réglez l'écartement des tiges, l'épaisseur de votre tablette et la distance entre les tiges et le dos du siège.",
    variants: sizes("Écartement des tiges", [["Étroit", "tiges à 150 mm hors tout", { a: 150, b: 15, c: 42 }], ["Standard", "tiges à 170 mm hors tout", { a: 170, b: 15, c: 42 }], ["Large", "tiges à 200 mm hors tout", { a: 200, b: 15, c: 42 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "gris", label: "Gris béton", hex: "#8a8c8e", roughness: 0.7 },
      { id: "moka", label: "Moka", hex: "#5b4034", roughness: 0.6 }
    ],
    impression: { matiere: "asa", orientation: POSE.retourne, supports: true, parPlateau: 1,
      remarques: "Tête en bas, barre à plat contre le plateau (fibres dans le sens de l'effort) ; supports sous les crochets." },
    custom: {
      astuce: "Un réglet gradué suffit : le guide explique chaque cote.",
      outil: "Un réglet ou un mètre ruban gradué en millimètres.",
      params: [
        { ...param("a", "Écartement extérieur des tiges", 110, 230, 170), court: "tiges",
          aide: "Mesurez à l'horizontale, au ras de l'appui-tête, du bord extérieur d'une tige au bord extérieur de l'autre (pas d'axe en axe). Ajoutez le diamètre d'une tige à l'écart entre leurs axes si vous ne mesurez que celui-ci.",
          schema: `<svg viewBox="0 0 160 110"><rect x="10" y="10" width="140" height="22" rx="8"/><rect x="34" y="32" width="14" height="66"/><rect x="112" y="32" width="14" height="66"/><path class="cote" d="M34 70h92M39 66l-5 4 5 4M121 66l5 4-5 4"/><text x="76" y="64">A</text></svg>` },
        { ...param("b", "Épaisseur de la tablette", 6, 22, 15), court: "tablette",
          aide: "Mesurez la tablette telle que vous l'utiliserez, coque comprise, sur la tranche qui se pose dans les petits crochets : de la face avant à la face arrière, à l'endroit le plus épais de cette tranche.",
          schema: `<svg viewBox="0 0 160 110"><rect x="10" y="44" width="116" height="20" rx="6"/><path class="ghost" d="M18 50h100"/><path class="cote" d="M126 44h20M126 64h20M140 28v16M140 80V64M137 39l3 5 3-5M137 69l3-5 3 5"/><text x="134" y="100">B</text></svg>` },
        { ...param("c", "Distance dos du siège – tiges", 30, 65, 42), court: "distance",
          aide: "Appui-tête en place, mesurez à l'horizontale, en haut du dossier : de la face arrière du dossier (celle que voient les passagers arrière) jusqu'au bord avant d'une tige, côté pare-brise. Une règle posée à plat sur le haut du dossier aide à viser.",
          schema: `<svg viewBox="0 0 160 110"><rect x="30" y="6" width="56" height="24" rx="10"/><rect x="34" y="52" width="26" height="54" rx="6"/><circle cx="96" cy="40" r="9"/><path class="cote" d="M60 74h45M65 70l-5 4 5 4M100 70l5 4-5 4"/><text x="76" y="68">C</text></svg>` }
      ]
    },
    photos: [
      { src: "assets/photos/crochet-appui-tete/1.webp", alt: "Tablette posée sur les petits crochets derrière un siège avant, un sac et une gourde suspendus aux grands crochets" },
      { src: "assets/photos/crochet-appui-tete/2.webp", alt: "Gros plan des grands crochets : sangle de sac et mousqueton de gourde", pos: "50% 40%" }
    ],
    photosNote: "Photos d'illustration : modèle proche, la fixation et les détails diffèrent de la pièce livrée"
  },

  /* ---------- 03 · Meubles & Rangement ---------- */
  {
    id: "boite-rugged", universe: "meubles", matiere: "petg", shape: "case", model: "boite-rugged", popular: true,
    name: "Boîte robuste à loquets",
    tagline: "Une boîte qui encaisse les chocs, aux dimensions de ce que vous rangez.",
    desc: "Couvercle à charnière intégrée, deux loquets qui se clipsent et un rebord qui emboîte le couvercle. Réglez la longueur, la largeur et la hauteur intérieures : charnière, loquets et parois gardent leurs vraies cotes, seule la boîte s'agrandit.",
    variants: sizes("Format intérieur", [["S", "120 × 80 × 40 mm", { a: 120, b: 80, c: 40 }], ["M", "150 × 100 × 50 mm", { a: 150, b: 100, c: 50 }], ["L", "220 × 150 × 80 mm", { a: 220, b: 150, c: 80 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "marine", label: "Bleu nuit", hex: "#2e3e5c", roughness: 0.65 },
      { id: "sable", label: "Sable", hex: "#d8c39a", roughness: 0.65 }
    ],
    impression: { matiere: "petg", orientation: POSE.debout, supports: false, parPlateau: 1,
      remarques: "Quatre pièces dans l'orientation des fichiers d'origine : boîte ouverture en haut, couvercle retourné, loquets debout sur leur tranche.", pieces: [
      { nom: "boîte" }, { nom: "couvercle", orientation: POSE.retourne },
      { nom: "loquet", orientation: [[-1, 0, 0], [0, 1, 0], [0, 0, -1]] }, { nom: "loquet", orientation: [[-1, 0, 0], [0, 1, 0], [0, 0, -1]] }] },
    custom: { params: [
      param("a", "Longueur intérieure", 110, 245, 150, 5),
      param("b", "Largeur intérieure", 60, 230, 100, 5),
      param("c", "Hauteur intérieure", 35, 150, 50, 5)
    ] },
    photos: [
      { src: "assets/photos/boite-rugged/1.webp", alt: "Boîte robuste ouverte, couvercle garni de mousse, outils et multimètre rangés à l'intérieur" },
      { src: "assets/photos/boite-rugged/2.webp", alt: "Gros plan d'un loquet clipsé sur le rebord du couvercle", pos: "50% 40%" }
    ],
    photosNote: "Photos : coloris de démonstration, mousse et outils non fournis"
  },
  {
    id: "support-casque-treillis", universe: "bureau", matiere: "petg", shape: "headstand", model: "support-casque-treillis",
    name: "Support casque Treillis",
    tagline: "Un vrai présentoir pour votre casque, léger comme une dentelle.",
    desc: "Socle plein, colonne et tête en treillis ajouré, appui bombé qui épouse l'arceau sans le marquer. Réglez la hauteur pour que les coussinets ne touchent pas le bureau, et la largeur de votre arceau, que l'appui déborde de 4 mm de chaque côté : le treillis garde la même maille, il gagne simplement des cellules.",
    variants: sizes("Taille du casque", [["Compact", "supra-auriculaire", { a: 220, b: 100 }], ["Standard", "circum-auriculaire", { a: 250, b: 120 }], ["Grand", "casque de studio", { a: 255, b: 140 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "gris", label: "Gris béton", hex: "#8a8c8e", roughness: 0.7 },
      { id: "rouge", label: "Rouge brique", hex: "#a8382f", roughness: 0.62 }
    ],
    impression: { matiere: "petg", orientation: POSE.debout, supports: false, parPlateau: 2,
      remarques: "Debout sur son socle : le treillis se soutient seul." },
    custom: { params: [
      param("a", "Hauteur totale du support", 200, 255, 250, 5),
      param("b", "Largeur de l'arceau du casque", 80, 160, 120, 5)
    ] },
    photos: [
      { src: "assets/photos/support-casque-treillis/1.webp", alt: "Support casque Treillis posé sur un bureau en bois, un casque circum-auriculaire suspendu à son appui" },
      { src: "assets/photos/support-casque-treillis/2.webp", alt: "Support casque Treillis vu de trois quarts : socle plein, colonne et tête en treillis" },
      { src: "assets/photos/support-casque-treillis/3.webp", alt: "Support casque Treillis vu de l'autre côté, nervure centrale dans la tête" },
      { src: "assets/photos/support-casque-treillis/4.webp", alt: "Gros plan du treillis sous l'appui bombé" }
    ],
    photosNote: "Photos : coloris de démonstration, casque non fourni"
  },
  {
    id: "organisateur-bureau", universe: "bureau", matiere: "petg", shape: "organizer", model: "organisateur-bureau",
    name: "Organisateur de bureau",
    tagline: "Téléphone, montre, écouteurs, clés : tout a sa place, tout se recharge.",
    desc: "Une seule pièce pour tout poser le soir. Le téléphone s'appuie sur un dossier incliné, sans rien sur les côtés : un grand modèle déborde librement. Son câble passe sous le socle et ressort à l'avant par une fente plus étroite que la prise, qui reste posée sur le rebord une fois débranchée. Le palet de la montre se loge dans le poteau, le bracelet s'enfile par le haut. Deux crochets à clés, un pot à stylos, un vide-poche ; les câbles se clipsent dans les rainures du dessous et sortent ensemble à l'arrière. Chargeurs non fournis ; produit non affilié aux marques citées.",
    variants: sizes("Configuration", [
      ["Apple", "Apple Watch charge rapide, AirPods sur MagSafe, 2 téléphones", { a: "apple-rapide", b: "magsafe", c: "telephone" }],
      ["Samsung", "Galaxy Watch, écouteurs par USB-C, étui à lunettes", { a: "galaxy", b: "usbc", c: "lunettes" }],
      ["Essentiel", "poteau de montre sans palet, coupelle, vide-poche", { a: "simple", b: "plateau", c: "vide-poche" }]
    ]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "gris-clair", label: "Gris clair", hex: "#c9c8c4", roughness: 0.68 },
      { id: "sable", label: "Sable", hex: "#cdb894", roughness: 0.66 }
    ],
    impression: { matiere: "petg", orientation: POSE.debout, supports: false, parPlateau: 1,
      remarques: "Debout sur son socle, seul sur le plateau (254 × 165 mm). Sans support : dossiers inclinés de 20°, crochets à 45°, logement du palet en goutte. Ponts : encoche arrière (32 mm), plafond du logement MagSafe (Ø 56 mm) ou Qi (Ø 72 mm) sous le socle, à soigner (ventilation à fond)." },
    custom: { params: [
      choix("a", "Chargeur de montre", [["apple", "Apple Watch"], ["apple-rapide", "Apple Watch, charge rapide"],
        ["galaxy", "Galaxy Watch 4 à 7, Ultra"], ["pixel", "Pixel Watch 2 et 3"], ["simple", "Sans palet (Garmin et autres)"]]),
      choix("b", "Écouteurs", [["plateau", "Coupelle"], ["usbc", "USB-C"], ["magsafe", "MagSafe"], ["qi", "Qi"]]),
      choix("c", "2ᵉ emplacement", [["telephone", "Téléphone"], ["lunettes", "Lunettes"], ["vide-poche", "Vide-poche"]])
    ] }
  },
  {
    id: "organiseur-tiroir", universe: "meubles", matiere: "petg", shape: "tray", model: "organiseur-tiroir", popular: true,
    name: "Organiseur de tiroir",
    tagline: "Un casier qui épouse exactement votre tiroir.",
    desc: "Fini les centimètres perdus : l'organiseur est fabriqué à la cote intérieure de votre tiroir. Au-delà de 25 cm, il arrive en modules qui se posent côte à côte.",
    variants: sizes("Format", [["Petit", "200 × 300", { a: 200, b: 300 }], ["Moyen", "300 × 400", { a: 300, b: 400 }], ["Grand", "400 × 500", { a: 400, b: 500 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "moutarde", label: "Jaune moutarde", hex: "#d4a72c", roughness: 0.62 },
      { id: "bleu", label: "Bleu lagon", hex: "#5fa8d3", roughness: 0.6 }
    ],
    impression: { matiere: "petg", orientation: POSE.debout, supports: false, plateaux: 3,
      remarques: "Chaque module debout sur son fond." },
    custom: { params: [param("a", "Largeur intérieure du tiroir", 120, 560, 320, 5), param("b", "Profondeur intérieure du tiroir", 150, 560, 420, 5)] }
  },
  {
    id: "vide-poche-cles", universe: "meubles", matiere: "pla", shape: "hook", model: "vide-poche-cles", popular: true,
    name: "Vide-poche porte-clés",
    tagline: "Les clés accrochées, la monnaie dans le bac, dès l'entrée.",
    desc: "Un dosseret qui s'enroule en haut en une tablette à crochets, posé sur un bac qui lui sert de pied : les trousseaux pendent au-dessus du bac, les pièces, écouteurs et cartes tombent dedans. Rien à fixer au mur, il se pose sur le meuble d'entrée. Réglez la largeur (un crochet tous les 20 mm), la profondeur du bac et la hauteur pour les longs trousseaux.",
    variants: sizes("Largeur", [["Compact", "60 mm, 3 crochets", { a: 60, b: 60, c: 110 }], ["Standard", "75 mm, 4 crochets", { a: 75, b: 75, c: 120 }], ["Large", "120 mm, 6 crochets", { a: 120, b: 80, c: 130 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "moka", label: "Brun cacao", hex: "#5b463d", roughness: 0.62 },
      { id: "blanc", label: "Blanc", hex: "#ecebe6", roughness: 0.6 }
    ],
    impression: { matiere: "pla", orientation: POSE.surLeCote, supports: false, parPlateau: 6,
      remarques: "Sur le côté : dosseret, tablette et crochets ont leur profil à plat." },
    custom: { params: [
      param("a", "Largeur", 60, 180, 75, 5),
      param("b", "Profondeur du bac", 55, 120, 75, 5),
      param("c", "Hauteur totale", 100, 180, 120, 5)
    ] },
    photos: [
      { src: "assets/photos/vide-poche-cles/1.webp", alt: "Le vide-poche sur un meuble d'entrée, clés et télécommande de voiture aux crochets, pièces et écouteurs dans le bac" },
      { src: "assets/photos/vide-poche-cles/2.webp", alt: "Le vide-poche vu de trois quarts : quatre crochets en J sous la tablette, bac aux coins arrondis" },
      { src: "assets/photos/vide-poche-cles/3.webp", alt: "Gros plan sur les crochets qui pendent de la tablette" },
      { src: "assets/photos/vide-poche-cles/4.webp", alt: "Gros plan sur le bac et ses parois arrondies" }
    ],
    photosNote: "Photos : coloris brun cacao ; la vue 3D montre le coloris choisi"
  },
  {
    id: "distributeur-cotons", universe: "meubles", matiere: "petg", shape: "dispenser", model: "distributeur-cotons",
    name: "Distributeur cotons & cotons-tiges",
    tagline: "Les disques à portée de main, les cotons-tiges juste à côté.",
    desc: "Un tube où s'empilent les disques de coton, avec une fente frontale arrondie pour attraper le dernier du bas, et un pot accolé pour les cotons-tiges. Réglez le diamètre de vos disques : le tube garde 2,5 mm de jeu pour qu'ils glissent sans flotter. Choisissez ensuite la hauteur de la pile et celle du pot.",
    variants: sizes("Taille de la pile", [["Compact", "environ 50 disques", { a: 58, b: 110, c: 45 }], ["Standard", "environ 80 disques", { a: 58, b: 150, c: 50 }], ["Grand", "environ 110 disques", { a: 60, b: 190, c: 55 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "olive", label: "Vert olive", hex: "#6f7a45", roughness: 0.68 },
      { id: "bronze", label: "Bronze", hex: "#9a7240", roughness: 0.38, metalness: 0.55 }
    ],
    impression: { matiere: "petg", orientation: POSE.debout, supports: false, parPlateau: 4,
      remarques: "Debout sur son fond, fente et pot ouverts vers le haut." },
    custom: { params: [
      param("a", "Diamètre de vos disques de coton", 45, 75, 58, 1),
      param("b", "Hauteur du distributeur", 100, 200, 150, 5),
      param("c", "Hauteur du pot à cotons-tiges", 35, 70, 50, 5)
    ] },
    photos: [
      { src: "assets/photos/distributeur-cotons/1.webp", alt: "Distributeur posé au bord d'un lavabo, pile de disques visible par la fente et cotons-tiges dans le pot" },
      { src: "assets/photos/distributeur-cotons/2.webp", alt: "Distributeur de trois quarts sur fond clair, tube plein de disques et pot de cotons-tiges" },
      { src: "assets/photos/distributeur-cotons/3.webp", alt: "Gros plan sur le haut du tube et la pile de disques de coton" },
      { src: "assets/photos/distributeur-cotons/4.webp", alt: "Gros plan sur la fente vide et le pot accolé" }
    ],
    photosNote: "Photos : rendus de démonstration, coloris crème ; disques et cotons-tiges non fournis"
  },
  {
    id: "station-brosses-dents", universe: "meubles", matiere: "petg", shape: "toothbrush", model: "station-brosses-dents",
    name: "Station brosses à dents",
    tagline: "Rechargez quand il faut, pas en permanence.",
    desc: "Une brosse qui reste toujours sur son chargeur fatigue sa batterie. Ici, elle attend debout sur son support et ne passe sur le chargeur que pour recharger. Pour le chargeur rond Oral-B type 3757 (Pro, Vitality, iO2 à iO6) ; pas le socle magnétique des iO7 à iO9. Produit non affilié à Oral-B.",
    variants: sizes("Configuration", [["Solo", "1 chargeur, 1 support", { a: 1, b: 1 }], ["Duo", "2 chargeurs, 2 supports", { a: 2, b: 2 }], ["Famille", "2 chargeurs, 4 supports", { a: 2, b: 4 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "sauge", label: "Vert sauge", hex: "#9aa88c", roughness: 0.65 },
      { id: "rose", label: "Rose poudré", hex: "#dca8a4", roughness: 0.62 }
    ],
    impression: { matiere: "petg", orientation: POSE.debout, supports: false, parPlateau: 4,
      remarques: "À plat sur son dessous : logements traversants, cuvettes ouvertes vers le haut ; sortie de câble en pont." },
    custom: { params: [
      { ...param("a", "Chargeurs", 1, 2, 2), type: "compte", unite: ["chargeur", "chargeurs"] },
      { ...param("b", "Supports de pose", 1, 4, 2), type: "compte", unite: ["support de pose", "supports de pose"] }
    ] },
    photos: [
      { src: "assets/photos/station-brosses-dents/1.webp", alt: "Station en vert sauge : deux logements de chargeur à l'arrière, trois supports de pose avec leur picot à l'avant" },
      { src: "assets/photos/station-brosses-dents/2.webp", alt: "Station en rose poudré, deux chargeurs et quatre supports de pose, vue de trois quarts" },
      { src: "assets/photos/station-brosses-dents/3.webp", alt: "Station Solo en noir mat : un support de pose devant, un logement de chargeur derrière avec sa sortie de câble" }
    ]
  },
  {
    id: "distributeur-oeufs-boucle", universe: "meubles", matiere: "petg", shape: "eggs", model: "distributeur-oeufs-boucle",
    name: "Distributeur d'œufs en boucle",
    tagline: "La forme d'origine, avec ses berceaux galbés.",
    desc: "Couchez les œufs en travers dans le bac du haut : ils roulent jusqu'à la boucle, font demi-tour et redescendent par le bac du bas jusqu'à son bout relevé, où l'on prend le premier. Chaque œuf repose sur deux berceaux galbés, de part et d'autre d'une fente qui laisse voir les œufs du dessous. Les berceaux accueillent les œufs du commerce, du calibre moyen au gros ; la longueur du distributeur fixe le nombre d'œufs.",
    variants: sizes("Longueur du distributeur", [["Compact", "environ 6 œufs", { a: 214 }], ["Moyen", "environ 7 œufs", { a: 244 }], ["Grand", "environ 8 œufs", { a: 274 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "blanc", label: "Coquille d'œuf", hex: "#ece3d2", roughness: 0.7 }
    ],
    impression: { matiere: "petg", orientation: POSE.enDiagonale, supports: true, parPlateau: 1,
      remarques: "Couché sur un flanc, en diagonale du plateau (il est plus long que le plateau). Supports sous les berceaux et dans la boucle." },
    custom: { params: [
      param("a", "Longueur du distributeur", 210, 280, 274)
    ] }
  },
  {
    id: "cintre-sac", universe: "meubles", matiere: "petg", shape: "hook", model: "cintre-sac",
    name: "Cintre à sac pour tringle",
    tagline: "Le sac à dos rangé dans la penderie, comme une veste.",
    desc: "Un crochet épais qui se pose sur la tringle de votre penderie, et une large barre courbe pour accrocher la poignée ou les bretelles d'un sac à dos, d'un cabas ou d'un sac de sport. Le crochet est ajusté au diamètre de votre tringle.",
    variants: sizes("Diamètre de la tringle", [["Ø 19", "fine", { a: 19 }], ["Ø 25", "standard", { a: 25 }], ["Ø 32", "épaisse", { a: 32 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "marine", label: "Bleu nuit", hex: "#2e3e5c", roughness: 0.65 },
      { id: "sable", label: "Sable", hex: "#d8c39a", roughness: 0.65 }
    ],
    impression: { matiere: "petg", orientation: POSE.aPlat, supports: false, parPlateau: 15,
      remarques: "Couché, voile contre le plateau." },
    custom: { params: [param("a", "Diamètre de la tringle", 15, 40, 25)] },
    /* Photos commerciales (facultatif) : 1re = vignette du catalogue. note = taille photographiée */
    photos: [
      { src: "assets/photos/cintre-sac/1.webp", alt: "Deux sacs à dos suspendus à la tringle d'une penderie par les cintres" },
      { src: "assets/photos/cintre-sac/2.webp", alt: "Gros plan du crochet posé sur la tringle, une sangle de sac accrochée", pos: "50% 45%" }
    ],
    photosNote: "Photos : modèle standard, coloris de démonstration"
  },
  {
    id: "pince-sac-verseur", universe: "meubles", matiere: "petg", shape: "bagclip", model: "pince-sac-verseur",
    name: "Pince à sac avec bec verseur",
    tagline: "Le paquet de café refermé, et un bec pour verser sans en mettre partout.",
    desc: "Glissez le bec dans l'ouverture du sac, rabattez les deux bras : ils pincent le film tout le long et serrent le bas du bec dans sa poche en goutte. Pour verser, on dévisse le bouchon d'un quart de tour, pas plus. Café en grains, riz, sucre, croquettes : la pince est faite à la largeur de votre sac posé à plat.",
    variants: sizes("Largeur du sac à plat", [["S", "≈ 110 mm", { a: 110 }], ["M", "≈ 140 mm", { a: 140 }], ["L", "≈ 180 mm", { a: 180 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "moka", label: "Brun café", hex: "#5b3a29", roughness: 0.62 },
      { id: "sauge", label: "Vert sauge", hex: "#8fa58a", roughness: 0.65 }
    ],
    impression: { matiere: "petg", orientation: POSE.debout, supports: false, parPlateau: 3,
      remarques: "Quatre pièces sans support : bras à plat (celui à bague retourné, bague contre le plateau), bec debout, bouchon retourné.", pieces: [
      { nom: "bras B (bague et crochet)", orientation: POSE.retourne }, { nom: "bras A (axe)" },
      { nom: "bec" }, { nom: "bouchon", orientation: POSE.retourne }] },
    custom: { params: [param("a", "Largeur du sac à plat", 110, 230, 140, 5)] },
    photos: [
      { src: "assets/photos/pince-sac-verseur/1.webp", alt: "Pince noire fermée sur un sachet de café kraft posé sur un plan de travail, bouchon sur le bec" },
      { src: "assets/photos/pince-sac-verseur/2.webp", alt: "Pince fermée vue de trois quarts, bouchon strié vissé sur le bec" },
      { src: "assets/photos/pince-sac-verseur/3.webp", alt: "Gros plan du goulot fileté, bouchon soulevé au-dessus", pos: "50% 40%" },
      { src: "assets/photos/pince-sac-verseur/4.webp", alt: "Pièces à plat : bras ouverts à la charnière, bec et bouchon" }
    ],
    photosNote: "Visuels d'illustration, coloris noir mat"
  },
  {
    id: "support-aerosol-skadis", universe: "meubles", matiere: "asa", shape: "cup", model: "support-aerosol-skadis",
    name: "Support de bombe pour SKADIS",
    tagline: "La bombe aérosol rangée debout sur le panneau perforé, toujours à portée de main.",
    desc: "Un gobelet qui s'accroche au panneau IKEA SKADIS sans outil : deux crochets passent dans les trous du haut, deux ergots calent la pièce plus bas. Côtés en creux et encoche à l'avant pour saisir la bombe d'une main, fond ajouré qui la retient par son rebord. Réglez le diamètre de votre bombe et la hauteur du support.",
    variants: sizes("Diamètre de la bombe", [["Ø 45", "petit format", { a: 45, b: 60 }], ["Ø 54", "standard", { a: 54, b: 60 }], ["Ø 65", "bombe de peinture", { a: 65, b: 70 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "gris", label: "Gris béton", hex: "#8a8c8e", roughness: 0.7 },
      { id: "rouge", label: "Rouge brique", hex: "#a8382f", roughness: 0.62 }
    ],
    impression: { matiere: "asa", orientation: POSE.debout, supports: true, parPlateau: 9,
      remarques: "Debout sur son fond ajouré ; supports sous les crochets et les ergots SKADIS." },
    custom: { params: [
      param("a", "Diamètre de la bombe", 40, 80, 54),
      param("b", "Hauteur du support", 60, 110, 60, 5)
    ] },
    photos: [
      { src: "assets/photos/support-aerosol-skadis/1.webp", alt: "Bombe aérosol rangée dans le support, accroché à un panneau perforé d'atelier", pos: "50% 60%" },
      { src: "assets/photos/support-aerosol-skadis/2.webp", alt: "Le support vu de trois quarts : gobelet, encoche avant et crochets à l'arrière" },
      { src: "assets/photos/support-aerosol-skadis/3.webp", alt: "Le support vu de profil : côté en creux et crochets SKADIS" }
    ],
    photosNote: "Photos : prototype Ø 54 imprimé en gris, coloris de démonstration ; bombe non fournie"
  },
  {
    id: "support-accessoires-aspirateur", universe: "meubles", matiere: "petg", shape: "rack", model: "support-accessoires-aspirateur",
    name: "Support mural d'accessoires d'aspirateur",
    tagline: "Les embouts de l'aspirateur balai rangés au mur, prêts à être clipsés.",
    desc: "Une tablette à claire-voie qui se visse au mur, à côté du socle de votre aspirateur balai. Trois anneaux reçoivent l'embout des accessoires (brosse, suceur, mini-turbo) ; une fente à l'avant de chaque anneau laisse passer le bouton de déverrouillage. Deux vis dans le dos, accessibles par l'avant. Réglez le diamètre de l'embout, la longueur du support et sa distance au mur pour les têtes les plus larges.",
    variants: sizes("Format", [["Compact", "180 mm", { a: 35.8, b: 180, c: 55 }], ["Standard", "196 mm", { a: 35.8, b: 196, c: 60 }], ["Large", "240 mm", { a: 35.8, b: 240, c: 75 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "gris", label: "Gris acier", hex: "#8f9399", roughness: 0.55 },
      { id: "violet", label: "Violet prune", hex: "#6a4c93", roughness: 0.6 }
    ],
    impression: { matiere: "petg", orientation: POSE.debout, supports: false, parPlateau: 2,
      remarques: "Debout, dessous contre le plateau : claire-voie ouverte, perçages du dos et des lisses en pont." },
    custom: { params: [
      param("a", "Diamètre extérieur de l'embout", 30, 45, 35.8, 0.1),
      param("b", "Longueur du support", 180, 250, 196),
      param("c", "Distance du mur à l'axe des anneaux", 50, 90, 60)
    ] },
    photos: [
      { src: "assets/photos/support-accessoires-aspirateur/1.webp", alt: "Le support posé sur une table : claire-voie et trois anneaux" },
      { src: "assets/photos/support-accessoires-aspirateur/2.webp", alt: "Support vissé au mur à côté d'un aspirateur balai, trois accessoires rangés dans les anneaux", pos: "50% 40%" },
      { src: "assets/photos/support-accessoires-aspirateur/3.webp", alt: "Le support vu de face : nervures, perçages du dos et anneaux" },
      { src: "assets/photos/support-accessoires-aspirateur/4.webp", alt: "Le support vu de trois quarts : fente avant des anneaux" }
    ],
    photosNote: "Photos : prototype d'origine, coloris de démonstration ; aspirateur et accessoires non fournis"
  },

  /* ---------- 04 · Déco & Objets ---------- */
  {
    id: "chat-lord", universe: "deco", matiere: "asa", shape: "cat", model: "chat-lord",
    name: "Chat Lord",
    tagline: "Un buste de chat couronné de lauriers, drapé à l'antique.",
    desc: "Un buste sculpté façon empereur romain, imprimé d'un seul bloc sur son piédouche. Choisissez sa hauteur, du petit compagnon de bureau à la pièce qui trône sur une étagère : les proportions restent identiques.",
    variants: sizes("Hauteur", [["S", "100 mm", { a: 100 }], ["M", "150 mm", { a: 150 }], ["L", "200 mm", { a: 200 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "blanc", label: "Blanc marbre", hex: "#e6e2d8", roughness: 0.5 },
      { id: "bronze", label: "Bronze", hex: "#9a7240", roughness: 0.38, metalness: 0.55 }
    ],
    impression: { matiere: "asa", orientation: POSE.debout, supports: true, parPlateau: 6,
      remarques: "Debout sur son piédouche ; supports sous les épaules." },
    custom: { params: [
      param("a", "Hauteur du buste", 80, 220, 150, 5)
    ] },
    photos: [
      { src: "assets/photos/chat-lord/1.webp", alt: "Buste de chat couronné de lauriers posé sur un bureau en bois, près d'une fenêtre", pos: "40% 50%" },
      { src: "assets/photos/chat-lord/2.webp", alt: "Le buste vu de profil : couronne de lauriers et toge drapée" },
      { src: "assets/photos/chat-lord/3.webp", alt: "Gros plan sur le visage du chat et les feuilles de laurier" },
      { src: "assets/photos/chat-lord/4.webp", alt: "Le buste vu de dos, toge et piédouche" }
    ],
    photosNote: "Photos : coloris gris de démonstration ; la vue 3D montre le coloris choisi"
  },
  {
    id: "duo-plage", universe: "deco", matiere: "pla", shape: "couple", model: "duo-plage",
    name: "Duo de plage",
    tagline: "Deux silhouettes main dans la main, prêtes pour la mise à l'eau.",
    desc: "Une figurine de couple au style figurine de collection : lui en combinaison de chasse sous-marine, sac sur le dos, elle en maillot, lunettes relevées sur la tête. Imprimée d'un seul bloc sur son socle rond, elle se règle en hauteur : du clin d'œil posé sur un bureau à la pièce qui trône sur une étagère.",
    variants: sizes("Hauteur", [["S", "110 mm", { a: 110 }], ["M", "130 mm", { a: 130 }], ["L", "160 mm", { a: 160 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "sable", label: "Sable", hex: "#d8c9b0", roughness: 0.65 },
      { id: "ocean", label: "Bleu océan", hex: "#5b6f94", roughness: 0.6 }
    ],
    impression: { matiere: "pla", orientation: POSE.debout, supports: true, parPlateau: 4,
      remarques: "Debout sur son socle ; supports sous les bras, les mains jointes, les lunettes et la queue de cheval." },
    custom: { params: [
      param("a", "Hauteur de la figurine", 110, 200, 130, 5)
    ] }
  },
  {
    id: "carapuce", universe: "deco", matiere: "pa12", shape: "turtle", model: "carapuce",
    name: "Carapuce",
    tagline: "La petite tortue la plus effrontée de l'étagère.",
    desc: "Une figurine de Carapuce, carapace sur le dos et queue en spirale, qui adresse un geste bien senti à qui passe devant. Imprimée d'un seul bloc, debout sur ses pattes, elle se règle en hauteur : du clin d'œil posé sur l'écran à la pièce qui ne passe pas inaperçue.",
    variants: sizes("Hauteur", [["S", "80 mm", { a: 80 }], ["M", "120 mm", { a: 120 }], ["L", "160 mm", { a: 160 }]]),
    colors: [
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "bleu", label: "Bleu lagon", hex: "#5fa8d3", roughness: 0.6 },
      { id: "sable", label: "Sable", hex: "#d8c39a", roughness: 0.65 }
    ],
    impression: { matiere: "pa12", orientation: POSE.debout, supports: true, parPlateau: 2,
      remarques: "Debout sur ses pattes ; supports sous les bras et la queue." },
    custom: { params: [
      param("a", "Hauteur de la figurine", 60, 200, 120, 5)
    ] },
    photos: [
      { src: "assets/photos/carapuce/1.webp", alt: "Carapuce de face, doigt levé, carapace sur le dos et queue en spirale" },
      { src: "assets/photos/carapuce/2.webp", alt: "Carapuce vu de dos : carapace à alvéoles et queue enroulée" },
      { src: "assets/photos/carapuce/3.webp", alt: "Maillage 3D de la figurine, vue de trois quarts" }
    ],
    photosNote: "Photos : rendus de démonstration, coloris beige ; la vue 3D montre le coloris choisi"
  },
  {
    id: "voiture-voronoi", universe: "deco", matiere: "asa", shape: "car", model: "voiture-voronoi",
    name: "Voiture Voronoï",
    tagline: "Une sportive à aileron, toute en dentelle de plastique.",
    desc: "Une voiture de sport ajourée de part en part : carrosserie en motif Voronoï, jantes à rayons, aileron arrière sur ses deux mâts. Imprimée d'un seul bloc, elle laisse passer la lumière et se pose sur un bureau ou une étagère. Choisissez sa longueur, de la miniature à la pièce qui attire l'œil.",
    variants: sizes("Longueur", [["S", "100 mm", { a: 100 }], ["M", "140 mm", { a: 140 }], ["L", "200 mm", { a: 200 }]]),
    colors: [
      { id: "blanc", label: "Blanc", hex: "#ecebe6", roughness: 0.6 },
      { id: "noir", label: "Noir mat", hex: "#2a2a2a" },
      { id: "rouge", label: "Rouge course", hex: "#b8322c", roughness: 0.5 }
    ],
    impression: { matiere: "asa", orientation: POSE.debout, supports: true, parPlateau: 3,
      remarques: "Sur ses roues ; supports sous la caisse." },
    custom: { params: [
      param("a", "Longueur de la voiture", 100, 240, 140, 5)
    ] },
    photos: [
      { src: "assets/photos/voiture-voronoi/1.webp", alt: "La voiture ajourée vue de trois quarts avant, aileron arrière sur ses mâts" },
      { src: "assets/photos/voiture-voronoi/2.webp", alt: "La voiture posée sur un bureau en bois, près d'un stylo plume et d'un bonsaï", pos: "40% 55%" },
      { src: "assets/photos/voiture-voronoi/3.webp", alt: "Gros plan sur la roue avant et le motif ajouré de la carrosserie" },
      { src: "assets/photos/voiture-voronoi/4.webp", alt: "Gros plan sur l'aileron arrière et ses deux mâts" }
    ],
    photosNote: "Photos : rendus de démonstration, coloris blanc ; la vue 3D montre le coloris choisi"
  }
];

EVARYSTH.getProduct = id => EVARYSTH.products.find(p => p.id === id);
EVARYSTH.getUniverse = id => EVARYSTH.universes.find(u => u.id === id);

/* Types de paramètre : cote en mm (défaut), compte (nombre entier d'éléments), choix (id d'une option) */
EVARYSTH.estCompte = prm => Boolean(prm && prm.type === "compte");
EVARYSTH.estChoix = prm => Boolean(prm && prm.type === "choix");
EVARYSTH.estMm = prm => Boolean(prm) && !EVARYSTH.estCompte(prm) && !EVARYSTH.estChoix(prm);
/* Option d'un paramètre choix d'après son id (undefined si inconnue) */
EVARYSTH.option = (prm, id) => (prm.options || []).find(o => o.id === id);
/* Produit sans cote en mm (seulement des comptes ou des choix) : textes « options » au lieu de « cotes » sur la fiche */
EVARYSTH.sansCote = p => !(p.custom && p.custom.params || []).some(EVARYSTH.estMm);
/* Nuancier commun : chaque produit propose ses coloris conseillés (`colors`, 2 ou 3, le 1er par défaut), puis toutes
   les teintes ci-dessous (« Plus de coloris » sur la fiche). `paletteComplete: false` sur un produit le limite à ses
   coloris conseillés (teinte indisponible dans sa matière). Un coloris conseillé garde sa teinte s'il partage un id. */
EVARYSTH.palette = [
  { id: "noir", label: "Noir mat", hex: "#2a2a2a", famille: "neutres" },
  { id: "gris", label: "Gris béton", hex: "#8a8c8e", famille: "neutres" },
  { id: "gris-clair", label: "Gris clair", hex: "#c9c8c4", famille: "neutres" },
  { id: "blanc", label: "Blanc", hex: "#ecebe6", famille: "neutres" },
  { id: "sable", label: "Sable", hex: "#d8c39a", famille: "neutres" },
  { id: "moka", label: "Moka", hex: "#5b4034", famille: "terre" },
  { id: "terracotta", label: "Terracotta", hex: "#c0643f", famille: "terre", roughness: 0.7 },
  { id: "rouge", label: "Rouge brique", hex: "#a8382f", famille: "terre" },
  { id: "orange", label: "Orange vif", hex: "#e8602c", famille: "vifs" },
  { id: "moutarde", label: "Jaune moutarde", hex: "#d4a72c", famille: "vifs" },
  { id: "rose", label: "Rose poudré", hex: "#dca8a4", famille: "vifs", roughness: 0.62 },
  { id: "violet", label: "Violet prune", hex: "#6a4c93", famille: "vifs" },
  { id: "marine", label: "Bleu nuit", hex: "#2e3e5c", famille: "froids" },
  { id: "bleu", label: "Bleu lagon", hex: "#5fa8d3", famille: "froids" },
  { id: "sauge", label: "Vert sauge", hex: "#9aa88c", famille: "froids" },
  { id: "olive", label: "Vert olive", hex: "#6f7a45", famille: "froids" },
  { id: "foret", label: "Vert forêt", hex: "#2f4a3a", famille: "froids" }
];
/* Familles du nuancier, dans l'ordre d'affichage du panneau « Tous les coloris » */
EVARYSTH.famillesColoris = [["neutres", "Neutres"], ["terre", "Tons terre"], ["vifs", "Vifs"], ["froids", "Bleus et verts"]];
/* Coloris proposés pour un produit : ses coloris conseillés, puis le reste du nuancier (sauf paletteComplete: false) */
EVARYSTH.colorisDe = p => {
  const propres = (p && p.colors) || [];
  if (!propres.length || p.paletteComplete === false) return propres;
  const ids = new Set(propres.map(c => c.id));
  return [...propres, ...EVARYSTH.palette.filter(c => !ids.has(c.id))];
};
/* Droit de rétractation (CGV, article 8) : seul un article sur-mesure qui porte au moins une cote en mm en est exclu
   (art. L221-28 3°) ; un article composé uniquement de comptes et de choix (liste fermée de la fiche) garde les 14 jours,
   comme une taille standard. Même règle sur la fiche, dans le panier et dans le Worker. */
EVARYSTH.horsRetractation = (p, mode) => mode === "custom" && !(p && EVARYSTH.sansCote(p));
/* Valeur sur-mesure en texte : « 42 mm », « 1 chargeur » / « 2 chargeurs » (compte), libellé de l'option (choix) */
EVARYSTH.texteCote = (prm, x) => {
  if (EVARYSTH.estChoix(prm)) { const o = EVARYSTH.option(prm, x); return o ? o.label : String(x); }
  if (!EVARYSTH.estCompte(prm)) return `${x} mm`;
  const [un, plusieurs] = prm.unite || [];
  return `${x} ${(Math.abs(x) >= 2 ? plusieurs : un) || ""}`.trim();
};

EVARYSTH.fmt = n => {
  const entier = Math.abs(n - Math.round(n)) < 0.005;
  return (entier ? Math.round(n) : n).toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: entier ? 0 : 2, maximumFractionDigits: entier ? 0 : 2 });
};
