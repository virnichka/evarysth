# Format des scénarios

Un scénario est un fichier JSON validé par `schema/scenario.schema.json` (format 1), puis par le vérificateur
(`worker/src/scenario/verifier.js`, lot E). Exemple complet et sans intérêt de jeu : `scenarios/exemple.json`.

## Confidentialité

Le dépôt est public. Il ne contient que le schéma, `scenarios/exemple.json` et les décors publics
`scenarios/<id>.public.json` (fiche, plan, pièces, éléments, personnages visibles à l'écran : rien de ce qu'un joueur ne
voit pas). Le scénario complet est envoyé par l'administrateur (`PUT /api/admin/scenarios/:id`) et stocké dans D1 ;
le navigateur n'en reçoit que la vue de son joueur. Un brouillon local se range dans `scenarios/prives/` (ignoré par git).

## Champs

| Champ | Rôle |
|---|---|
| `fiche` | Titre, univers, accroche, victime ; modes, nombre de joueurs, durées, tons et difficultés acceptés |
| `habillage` | Thème (`illustre`) et taille du plan (unités de grille) |
| `regles` | Actions par tour, questions par interrogatoire |
| `lieux[]` | Pièce : `liaisons` (réciproques), `verrou` (indice qui l'ouvre), `plan` (rectangle sur le plan), `depart`, `elements[]` fouillables (`type` dessiné par le thème, `zone` en % de la vue de pièce, texte `vide`) |
| `personnages[]` | Identité, `presentation` (publique), `caractere` (voix), `jouable`, `sait`, `cache[]` (secret, mensonge, `cedeSi.indice`, aveu), `objectifSecret`, `emploiDuTemps`, `actionSpeciale`, `initiatives`, `secours` (réponses sans IA : `defaut`, `esquive`, réaction par indice) |
| `verite` | Coupable (personnage jouable en mode Suspects), mobile, mode opératoire, `chronologie[]` horodatée avec témoins (rejouée à la révélation) |
| `indices[]` | Texte, lieu et élément où il se trouve (ou `depart` : remis au lancement), ce qu'il `prouve`, `vrai`, `accuse` / `disculpe`, `apparition` (tour minimal, indices prérequis, difficultés) |
| `evenements[]` | Par tour (0 = récit de départ) : texte, destinataires (`pour`), déplacements de personnages, indices révélés |
| `garde.interdits[]` | Motifs qu'aucune réponse de personnage ne doit contenir, sauf ceux listés dans `sauf` |

## Tours

Les tours s'écrivent sur une base de 5. Pour une partie en N tours (`REGLAGES.durees[].tours`), le tour t devient
⌈N × t / 5⌉ : en 3 tours, 1 → 1, 2 → 2, 3 → 2, 4 → 3, 5 → 3. Un emploi du temps donne la pièce à partir de chaque
tour (`{ "1": "salon", "3": "serre" }`) ; si deux entrées tombent sur le même tour, la dernière l'emporte.
Le dernier tour est celui du vote.

## Adaptation à la partie

- Nombre de joueurs : chaque joueur reçoit un personnage `jouable` ; les autres sont joués par l'IA.
- Mode Suspects : le joueur tiré au sort reçoit `verite.coupable`.
- Difficulté : un indice dont `apparition.difficultes` exclut la difficulté de la partie n'apparaît pas ; en Facile,
  l'IA rend les personnages plus bavards.
