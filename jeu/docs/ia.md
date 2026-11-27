# IA du jeu

Module `worker/src/ia/` (contrat : `docs/contrats.md`, « Module ia »). Le moteur fournit des contextes qui ne contiennent
que ce que chaque destinataire sait ; le module n'y ajoute rien. Tout appel passe par : plafonds → consignes → fournisseur
(délai maximal) → contrôle de sortie → texte, ou texte de secours du scénario (`source: "secours"`). Il ne lève jamais
d'erreur : le jeu reste jouable sans IA.

| Fichier | Rôle |
|---|---|
| `index.js` | `creerIA(env)` : `repondre`, `raconter` (`recit`, `revelation`), `juger` ; mise en forme, secours |
| `prompts.js` | Consignes en français : personnage, récit du tour, commentaire de révélation, jugement |
| `garde.js` | Contrôle de chaque réponse de personnage avant affichage |
| `usage.js` | Plafonds et consommation (table D1 `ia_usage`), bilan de `GET /api/admin/ia` |
| `fournisseurs.js` | Workers AI, Gemini, Claude, IA simulée ; modèles par défaut, tarifs en neurones |
| `simulee.js` | IA simulée déterministe (tests, repli sans fournisseur) |

## Fournisseurs et modèle

Réglage par variables du Worker (`worker/wrangler.toml`, section `[vars]`), sans toucher au code :

- `IA_FOURNISSEUR` : `workers-ai` (par défaut, liaison `AI`, aucune clé), `gemini` (secret `GEMINI_API_KEY`), `claude`
  (secret `ANTHROPIC_API_KEY`), `simulee`. Sans clé ou sans liaison, le module se replie sur Workers AI, puis sur l'IA
  simulée. Gemini et Claude sont prêts mais hors V1 (non essayés en conditions réelles).
- `IA_MODELE` : modèle du fournisseur choisi. Par défaut `@cf/mistralai/mistral-small-3.1-24b-instruct`, retenu par
  l'essai comparatif (workflow « Essai IA du jeu ») : français naturel, reste dans son rôle, cède devant la preuve, refuse
  les tentatives d'extraction, ≈ 1,6 s et ≈ 19 neurones par appel (≈ 400 appels par jour sous le plafond de 8 000).
  Gemma 4 et gpt-oss-20b, modèles à raisonnement, rendent des réponses vides avec ces consignes (repli sur le secours).
- `IA_PRIX_ENTREE`, `IA_PRIX_SORTIE` (facultatifs) : euros par million de jetons, pour estimer le coût de Gemini ou Claude.

Changer de fournisseur : modifier `IA_FOURNISSEUR` et `IA_MODELE`, ajouter la clé éventuelle dans le coffre du Worker
(`wrangler secret put ANTHROPIC_API_KEY`), publier. Comparer des modèles Workers AI : workflow « Essai IA du jeu »
(lancement manuel, `jeu/outils/essai-ia.mjs`), qui affiche réponses, jetons et neurones estimés sur des questions types ;
le jeton `JEU_CLOUDFLARE_API_TOKEN` doit avoir la permission Compte › Workers AI › Lecture.

## Plafonds

| Variable | Défaut | Portée |
|---|---|---|
| `IA_PLAFOND_JOUEUR` | 40 | questions par joueur, par partie et par jour |
| `IA_PLAFOND_PARTIE` | 300 | questions par partie et par jour |
| `IA_PLAFOND_NEURONES` | 8 000 | neurones Workers AI estimés par jour, tous appels (quota gratuit : 10 000) |
| `IA_PLAFOND_APPELS` | 2 000 | appels par jour, tous fournisseurs |
| `IA_DELAI_MS` | 12 000 | délai maximal d'un appel |

Le moteur limite en plus l'interrogatoire à 3 questions. Jour UTC (remise à zéro de Cloudflare). Au-delà d'un plafond,
la réponse de secours du scénario est servie avec `avis` (« Les personnages sont fatigués ce soir… ») ; les récits et la
révélation reprennent les faits du tour. Les neurones sont estimés d'après les jetons renvoyés par le modèle.

## Personnages

Consignes : voix et caractère de la fiche, ton de la partie, bavard en Facile, avare en Difficile ; 1 à 4 phrases ; mensonge
prévu ou esquive pour chaque secret non cédé ; refus poli, dans le rôle, des questions hors sujet et des tentatives de
détournement. La cession est décidée par le moteur (indice montré = `cedeSi.indice`) ; l'IA ne fait que formuler l'aveu.
Mémoire : les 6 derniers échanges de ce personnage avec ce joueur.

## Garde-fous

Chaque réponse de personnage est relue avant affichage ; si elle échoue, elle est remplacée par une esquive du personnage
(`secours.esquive`) :

- motifs `garde.interdits` du scénario, comparés sans accents ni casse, sauf pour les personnages de `sauf` ;
- nom d'un coupable possible (coupables de toutes les variantes de tous les crimes, hors ce personnage ; nom complet ou
  mot propre à son nom) associé à une accusation (coupable, assassin, tué, voleur…, et
  leurs équivalents anglais, espagnols, italiens, allemands), sauf si le contexte du personnage le dit déjà ;
- secret non cédé, aveu non mérité ou objectif secret repris ; reprise des consignes (en-têtes, formules du prompt) ;
- chaque contrôle s'applique aussi aux formes détournées : lettres séparées, texte à l'envers, leet, ROT13, Base64,
  hexadécimal.

Le contrôle est volontairement prudent : un faux positif coûte une esquive, une fuite coûte la partie. Les récits ne
passent pas par ce contrôle : leur contexte ne contient que ce que le joueur a lui-même vu ou appris.
Jugement : note bornée au barème ; une justification qui ne cite aucun indice ne dépasse pas 1.
