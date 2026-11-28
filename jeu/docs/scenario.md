# Format des scénarios

Un scénario est un fichier JSON validé par `schema/scenario.schema.json` (format 1), puis par le vérificateur
(`worker/src/scenario/verifier.js`). Exemple complet et sans intérêt de jeu : `scenarios/exemple.json`.

## Confidentialité

Le dépôt est public. Il ne contient que le schéma, `scenarios/exemple.json` et les décors publics
`scenarios/<id>.public.json` (fiche, plan, sites, pièces, éléments, personnages visibles à l'écran : rien de ce qu'un joueur ne
voit pas). Le scénario complet est envoyé par l'administrateur (`PUT /api/admin/scenarios/:id`) et stocké dans D1 ;
le navigateur n'en reçoit que la vue de son joueur. Un brouillon local se range dans `scenarios/prives/` (ignoré par git).

## Champs

| Champ | Rôle |
|---|---|
| `fiche` | Titre, univers, accroche, victime ; modes, nombre de joueurs, durées, tons et difficultés acceptés |
| `habillage` | Thème (`illustre`) et taille du plan (unités de grille) |
| `regles` | Actions par tour, questions par interrogatoire |
| `sites[]` | Lieux principaux (facultatif) : `id`, `nom`, `description`, `plan` (taille de son plan) ; voir « Sites » |
| `lieux[]` | Pièce (salle) : `site`, `entree`, `liaisons` (réciproques), `verrou` (indice qui l'ouvre), `plan` (rectangle sur le plan), `depart`, `elements[]` fouillables (`type` dessiné par le thème, `zone` en % de la vue de pièce, texte `vide`) |
| `personnages[]` | Identité, `presentation` (publique), `caractere` (voix), `jouable`, `sait`, `cache[]` (secret, mensonge, `cedeSi.indice`, aveu), `objectifSecret`, `emploiDuTemps`, `actionSpeciale`, `initiatives`, `secours` (réponses sans IA : `defaut`, `esquive`, réaction par indice) |
| `verite` | Un crime : coupable (personnage jouable en mode Suspects), mobile, mode opératoire, `chronologie[]` horodatée avec témoins (rejouée à la révélation). Plusieurs crimes ou vérités tirées au sort : `crimes[]` (voir ci-dessous) |
| `indices[]` | Texte, lieu et élément où il se trouve (ou `depart` : remis au lancement), ce qu'il `prouve`, `vrai`, `accuse` / `disculpe` (pour le `crime` indiqué, défaut : le premier), `apparition` (tour minimal, indices prérequis, difficultés, `variantes`) |
| `evenements[]` | Par tour (0 = récit de départ) : texte, destinataires (`pour`), déplacements de personnages, indices révélés, `variantes` |
| `garde.interdits[]` | Motifs qu'aucune réponse de personnage ne doit contenir, sauf ceux listés dans `sauf` |

## Sites

Un scénario peut se dérouler dans plusieurs **sites** (l'appartement, la boîte de nuit, le bar, le kebab…), chacun avec
ses salles et son plan. Sans `sites`, toutes les pièces forment un seul site implicite (`principal`, sans nom affiché).

```json
"sites": [
  { "id": "appart", "nom": "L'appartement", "plan": { "l": 8, "h": 5 } },
  { "id": "boite", "nom": "Le Galion", "description": "La boîte de nuit du port.", "plan": { "l": 10, "h": 6 } }
],
"lieux": [
  { "id": "salon", "nom": "Salon", "site": "appart", "depart": true, "liaisons": ["cuisine"], "plan": { "x": 0, "y": 0, "l": 4, "h": 5 }, "elements": [] },
  { "id": "vestiaire", "nom": "Vestiaire", "site": "boite", "entree": true, "liaisons": ["bar"], "plan": { "x": 0, "y": 0, "l": 3, "h": 6 }, "elements": [] }
]
```

- Avec `sites`, chaque salle a son `site` ; ses `liaisons` ne relient que des salles du même site, et son `plan` se
  place sur le plan de son site (`sites[].plan`, à défaut `habillage.plan`).
- **Entrée** : la salle `entree: true` du site (une au plus), à défaut sa 1re salle. C'est là qu'on arrive en venant
  d'un autre site ; elle peut être verrouillée (il faut alors sa clé, comme pour une porte).
- **Déplacement** : dans un site, comme sans sites. Changer de site se fait depuis n'importe quelle salle vers l'entrée
  d'un autre site (et au-delà, par ses liaisons) et coûte, comme tout déplacement, **1 action**.
- Pièce de départ, emplois du temps, événements et chronologie citent des salles de n'importe quel site.

## Identités des joueurs

Avec `fiche.identites: true`, chaque joueur donne en rejoignant son identité dans l'histoire (prénom, nom de famille
facultatif, genre `m` / `f`) et son rôle la prend au lancement. Un rôle que personne ne joue garde son identité par
défaut et revient à l'IA.

- Chaque personnage `jouable` porte `identite: { prenom, nom?, genre }` (identité par défaut, `nom` = son nom complet)
  et `role` : sa place dans l'histoire, sans nom propre (« l'héritier », « {heritier:le neveu|la nièce} de Victor »).
- Les textes du scénario (présentations, secrets, indices, événements, chronologie, réponses de secours, garde)
  désignent les personnages par des **repères**, remplacés au rendu par l'identité de la partie :
  `{id}` (prénom et nom, ou prénom seul), `{id.prenom}`, `{id.nom}` (nom de famille, à défaut prénom),
  `{id:forme masculine|forme féminine}` (accord selon le genre ; `identite.genre` requis pour ce personnage).
- Le vérificateur refuse un repère inconnu, un accord sur un personnage sans genre, et le nom ou prénom par défaut
  d'un rôle jouable écrit en dur dans un texte. Sans `fiche.identites`, les repères restent permis (identités par défaut)
  et rien n'est demandé aux joueurs.

## Plusieurs crimes et vérités tirées au sort

`verite.crimes[]` remplace les champs d'un crime (les deux formes s'excluent ; `verite` à un crime équivaut à un crime
`principal` à une seule variante). Au plus `LIMITES.crimesMax` crimes et `LIMITES.variantesParCrime` variantes par crime.

```json
"verite": { "crimes": [
  { "id": "photos", "nom": "Les photos", "question": "Qui a posté les photos compromettantes ?",
    "variantes": [
      { "id": "a", "coupable": "capitaine", "mobile": "…", "modeOperatoire": "…", "chronologie": [ … ],
        "sait": { "mousse": ["Il a vu {capitaine.prenom} pianoter sur son téléphone à 3 h."] },
        "cache": { "capitaine": [ { "id": "photos-a", "texte": "…", "mensonge": "…", "cedeSi": { "indice": "historique" } } ] } },
      { "id": "b", "coupable": "vigie", … } ] },
  { "id": "reserve", "nom": "La réserve", "question": "Qui a volé la réserve ?", "variantes": [ … ] } ] }
```

- Au lancement, une variante est tirée par crime (graine de la partie, hasard équiprobable) : parfois le même coupable
  pour deux crimes, parfois deux. Le tirage reste côté serveur jusqu'à la révélation.
- `sait` / `cache` d'une variante s'ajoutent à ceux des personnages quand elle est tirée (ce qu'ils savent et cachent
  de cette version) ; le reste de leur fiche est commun.
- Contenu propre à une version : `indices[].apparition.variantes` et `evenements[].variantes`, liste de `"crime.variante"`
  (présent si l'une d'elles est tirée ; sans `variantes`, toujours présent). Un indice qui accuse ou disculpe porte le
  `crime` qu'il concerne.
- Un vote par crime (question `question`), révélation et points par crime.
- Les `garde.interdits` s'appliquent quelle que soit la version ; le contrôle de sortie de l'IA protège les coupables de
  toutes les variantes.

## Tours

Les tours s'écrivent sur une base de 5. Pour une partie en N tours (`REGLAGES.durees[].tours`), le tour t devient
⌈N × t / 5⌉ : en 3 tours, 1 → 1, 2 → 2, 3 → 2, 4 → 3, 5 → 3. Un emploi du temps donne la pièce à partir de chaque
tour (`{ "1": "salon", "3": "serre" }`) ; si deux entrées tombent sur le même tour, la dernière l'emporte.
Le dernier tour est celui du vote.

## Adaptation à la partie

- Nombre de joueurs : chaque joueur reçoit un personnage `jouable` ; les autres sont joués par l'IA.
- Mode Suspects : chaque coupable tiré reçoit un joueur tiré au sort (un joueur différent par coupable tant qu'il en
  reste ; un même joueur porte deux crimes si la variante tirée le veut).
- Identités réelles (`fiche.identites: true`) : chaque joueur incarne son rôle sous sa propre identité (voir ci-dessous).
- Difficulté : un indice dont `apparition.difficultes` exclut la difficulté de la partie n'apparaît pas ; en Facile,
  l'IA rend les personnages plus bavards.

## Vérificateur

`verifierScenario(scenario)` → `{ ok, erreurs, avertissements }` (fonction pure, Worker et Node). Il valide d'abord le
schéma (une erreur de schéma arrête là), puis :

- **Références** : chaque pièce, élément, personnage et indice cité existe (liaisons, verrous, emplois du temps,
  prérequis, `cedeSi`, `secours.indices`, témoins, `deplace`, `revele`, `pour`, `sauf`) ; identifiants uniques ;
  un indice se trouve quelque part (élément de sa pièce, départ ou événement) ; prérequis sans cycle.
- **Plan** : liaisons réciproques, une seule pièce de départ, jamais verrouillée ; chaque pièce accessible, la clé d'une
  pièce verrouillée trouvable sans y entrer.
- **Sites** : identifiants uniques ; avec `sites`, chaque salle a un site connu, chaque site au moins une salle et une
  entrée au plus ; pas de liaison entre deux sites, pas de `site` ni d'`entree` sans `sites`. L'accessibilité et le coût
  des preuves comptent les changements de site (1 action, arrivée à l'entrée).
- **Chronologie** : faits dans l'ordre (un recul de plus de 12 h passe au lendemain : 23:40 puis 00:10) ; personne à
  deux endroits à la même heure (auteur ou témoin), personne qui remonte le temps.
- **Variantes** : chaque combinaison de variantes (une par crime) est contrôlée comme un scénario à part (tout ce qui
  suit) ; les `"crime.variante"` cités existent, `indices[].crime` existe, nombres de crimes et de variantes bornés.
- **Une seule solution** (par crime) : aucun indice vrai n'accuse un innocent ni ne disculpe le coupable ; au moins un indice vrai
  accuse le coupable ; chaque innocent accusé par une fausse piste est disculpé par un indice vrai.
- **Indices suffisants, sans hasard** : pour chaque durée et difficulté annoncées et chaque ensemble de personnages
  joués possible (coupable compris en mode Suspects, de `joueurs.min` à `joueurs.max`), toutes les pièces s'ouvrent et
  une preuve contre le coupable est atteignable (indices de départ des seuls personnages joués, événements, fouilles
  avec prérequis et clés, tour d'apparition dans la partie) ; le coût minimal de cette preuve (fouilles et pièces à
  traverser) tient dans les actions de la partie. Les joueurs se montrant leurs indices, un indice trouvé sert à tous.
- **Modes et joueurs** : assez de personnages jouables pour `joueurs.max`, coupable jouable en mode Suspects.
- **Garde-fous et secours** : au moins un motif interdit, aucun motif de moins de 3 caractères ; aucune réponse écrite
  (secours, initiatives) d'un personnage ne contient un motif qui lui est interdit (comparaison sans accents ni
  majuscules) ; chaque personnage a des réponses `defaut` non vides.

Les avertissements signalent ce qui est jouable mais fragile : une seule preuve atteignable, preuves seulement au
dernier tour, secret qui cède sans aveu ni réponse de secours, personnage sans esquive, deux entrées d'emploi du temps
fondues en 3 tours, rendez-vous d'initiative dans une pièce où le personnage n'est pas, nom du coupable non protégé.

## Écrire un scénario

1. Partir du décor public `scenarios/<id>.public.json` (ou en créer un) : pièces, éléments, personnages visibles.
   Le scénario complet en reprend exactement les identifiants (sites et rattachement des salles compris) ; il s'écrit dans `scenarios/prives/<id>.json`.
2. Écrire la vérité (coupable, mobile, mode opératoire, chronologie horodatée), puis les indices : des preuves vraies
   qui `accuse`nt le coupable, des fausses pistes (`vrai: false`) qui accusent des innocents, chacune démentie par un
   indice vrai qui les `disculpe`. Chaque personnage a un secret (`cache`) avec son mensonge et l'indice qui le fait
   céder, un objectif secret et des réponses de secours (`defaut`, `esquive`, une réaction par indice pertinent) :
   la partie doit se jouer sans IA.
3. Garde-fous : motifs qui révèlent la solution (nom du coupable avec « a tué », « a empoisonné »… ; détails du mode
   opératoire), sans viser ce que les indices montrent déjà.
4. Contrôler : `node jeu/outils/verifier-scenario.mjs scenarios/prives/<id>.json --simuler` (n'affiche jamais la
   solution). `--simuler` joue des parties avec le moteur (`outils/simulation.mjs` : joueurs méthodiques qui fouillent,
   se montrent leurs indices, font céder les personnages de l'IA et votent d'après les indices réunis) pour chaque
   durée, difficulté, nombre de joueurs extrême et combinaison de variantes. `cd jeu && node --test` contrôle aussi
   le scénario privé local `scenarios/prives/manoir-grevin.json` s'il existe.

## Charger un scénario

L'administrateur l'envoie à la base : `node jeu/outils/charger-scenario.mjs <fichier.json> [--visibilite=…]`, ou
`PUT /api/admin/scenarios/:id`. Les deux appliquent le schéma puis le vérificateur et refusent un scénario incohérent
(liste des erreurs dans la réponse). Le fichier ne passe jamais par le dépôt.

## Illustrations des pièces

Une pièce peut avoir une illustration propre au scénario : `site/decors/<scénario>/<lieu>.webp` (16:10, environ
960 × 600, ~60 à 100 Ko), déclarée avec les zones de ses éléments recalées sur l'image dans `site/decors/index.js`
(en % de la vue, comme `zone`). Le thème l'affiche à la place du dessin, éclaircie le jour et assombrie la nuit ; une
pièce sans illustration garde le dessin. Le test `interface.test.mjs` vérifie images, pièces, éléments et zones.
Les illustrations d'un scénario partagent un même style (même prompt de génération, même cadrage de face, même lumière).
