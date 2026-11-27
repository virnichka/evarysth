# Contrats du jeu

Interfaces entre le front (`site/`), le Worker (`worker/`), le Durable Object `Partie` et les modules internes.
Les constantes (routes, limites, réglages, codes d'erreur) sont dans `site/commun/contrat.js`, seule source de vérité :
ce document en décrit l'usage. Un changement de contrat se fait dans une PR à part, relue par le chef de projet.

## Architecture

```
navigateur ──► jeu.evarysth.fr (Cloudflare Pages)
                 ├─ site/…                 pages statiques (thème, écrans)
                 └─ functions/api/[[chemin]].js ──(liaison de service API)──► Worker evarysth-jeu-api
                                                                               ├─ D1 evarysth-jeu-db (comptes, parties, scénarios)
                                                                               ├─ Durable Object Partie (1 par partie : état de jeu)
                                                                               ├─ Workers AI (binding AI)
                                                                               └─ tâche planifiée */10 min → rondeDesTours
```

Le Worker n'a pas d'adresse publique (`workers_dev = false`) : tout passe par `jeu.evarysth.fr/api/`, même domaine
que les pages, donc un cookie de session `HttpOnly; Secure; SameSite=Lax` suffit (iPhone compris).
Sans `404.html`, Pages sert `index.html` pour toute adresse inconnue : `/p/K7RX` arrive au front, qui route lui-même.

## API HTTP

- JSON uniquement, préfixe `/api/`, réponses `cache-control: no-store`.
- Erreur : statut HTTP de `ERREURS[code]` et corps `{ "erreur": { "code": "plus_d_actions", "message": "…", "details"?: … } }`.
  Le `message` est en français, affichable tel quel.
- Requête non GET avec un en-tête `Origin` d'un autre domaine : 403 (protection CSRF, en plus de `SameSite`).
- Corps limité à `LIMITES.corpsMaxOctets`.
- Accès par route (`acces`) : `aucun`, `compte` (session valide), `hote` (rôle hôte ou admin), `admin`. Sans session : 401
  `non_connecte`. Les routes de partie vérifient en plus la participation (403 `interdit` sinon).
- Une route du contrat sans gestionnaire répond 501 `non_implemente` : le front peut s'appuyer sur la liste dès maintenant.
- Chaque module du Worker déclare `export const routes = { "GET /api/…": gestionnaire }` ;
  gestionnaire : `async ({ request, env, ctx, url, params, compte, corps }) => objet | Response`
  (objet → 200 JSON ; `undefined` → 204 ; `throw new ErreurApi(code, message)` → erreur).

### Comptes (lot A)

| Route | Corps | Réponse |
|---|---|---|
| `POST /api/auth/code` | `{ email }` | 204 (même réponse que l'adresse existe ou non) ; 429 au-delà de 3 envois/h par adresse ou 20/h par IP |
| `POST /api/auth/verifier` | `{ email, code }` | `{ compte }` + cookie de session (90 j) ; 400 `code_invalide` / `code_expire` |
| `POST /api/auth/deconnexion` | — | 204, cookie effacé |
| `GET /api/moi` | — | `{ compte }` |
| `PATCH /api/moi` | `{ pseudo?, reglages? }` | `{ compte }` |
| `DELETE /api/moi` | — | 204 (403 pour le dernier admin) ; compte, sessions, participations et parties non lancées supprimés ; dans une partie en cours, `Partie.quitter` puis participation conservée et compte anonymisé (sans e-mail ni session) : le joueur devient « Joueur parti » |

`compte` = `{ id, email, pseudo, role, reglages }`. Pseudo : 1 à `LIMITES.pseudoMax` caractères, unique dans une partie
(409 `conflit` sinon, au changement de pseudo comme en rejoignant). Le compte est créé à la première vérification d'un code.

### Parties (lot A)

| Route | Corps | Réponse |
|---|---|---|
| `GET /api/scenarios` | — | `{ scenarios: [ { id, fiche } ] }` (fiche publique uniquement ; scénarios publics, partagés entre hôtes ou à soi) |
| `GET /api/parties` | — | `{ parties: [ resumePartie ] }` (les miennes, hôte ou joueur) |
| `POST /api/parties` | `{ scenario, mode, duree, rythme?, ton, difficulte, maxJoueurs?, heureRecit? }` (absent = `REGLAGES.defaut`) | `{ partie: resumePartie }` ; 400 si la fiche du scénario ou `v1` ne le permet pas |
| `GET /api/invitations/:code` | — | `{ titre, accroche, hote, inscrits, etat, identites }` (page d'invitation, sans connexion) ; 429 au-delà de 30 / 10 min par IP (avec `rejoindre`) |
| `GET /api/parties/:id` | — | `{ partie: resumePartie, inscrits: [ { compteId, pseudo, hote, identite } ] }` |
| `POST /api/parties/:id/rejoindre` | `{ identite? }` | `{ partie }` ; 409 `partie_lancee` / `partie_pleine` ; 429 (plafond par IP partagé avec les invitations) |
| `PUT /api/parties/:id/identite` | `{ identite }` | `{ identite }` (son identité dans cette partie, avant lancement) ; 409 `partie_lancee` |
| `POST /api/parties/:id/exclure` | `{ compteId }` | 204 (avant lancement) |
| `POST /api/parties/:id/lancer` | `{ attribution?: { compteId: personnageId } }` | `{ partie }` ; appelle `Partie.initialiser` ; 400 si moins de `fiche.joueurs.min` inscrits, un inscrit sans pseudo, ou sans identité quand `fiche.identites` |

`resumePartie` = `{ id, titre, scenario, etat, reglages, hote: { compteId, pseudo }, nbInscrits, tour?, nbTours?, phase?, prochainTourLe?, identites? }` (`identites: true` si le scénario demande l'identité des joueurs).
`id` = code d'invitation de 4 caractères (sans 0/O/1/I), adresse `jeu.evarysth.fr/p/<id>` (casse indifférente).
Pendant un lancement (verrou `lance_le` posé, état encore `attente`), rejoindre, exclure et changer de pseudo répondent
409 `partie_lancee` ; un arrêt par l'admin pendant le lancement fait répondre 409 `conflit` à `lancer`.
`identite` = `{ prenom, nom, genre }` (`prenom` : 1 à `LIMITES.prenomMax` caractères ; `nom` : 0 à `LIMITES.nomFamilleMax`,
`""` si absent ; `genre` dans `GENRES`) ou `null` tant qu'elle n'est pas donnée ; deux inscrits ne peuvent avoir le même
prénom et nom (409 `conflit`). La dernière identité donnée est retenue dans `compte.reglages.identite` (pré-remplissage).
L'hôte est inscrit à sa partie dès la création ; `reglages` = `{ mode, duree, rythme, ton, difficulte, heureRecit, fuseau, maxJoueurs }`.
`rythme` (dans `REGLAGES.rythmes`, proposé pour tout scénario) : `auto`, les tours avancent à l'échéance de la durée ;
`hote`, la partie n'a pas d'échéance (`prochainTourLe` absent, `null` dans le Durable Object) et ne passe au tour
suivant, ou ne clôt le vote, que par `POST /api/parties/:id/avancer`. La durée fixe alors seulement le nombre de tours.

### Administration (lots A et C)

`GET /api/admin/hotes` → `{ hotes: [ { id, email, pseudo, role } ] }` ; `POST /api/admin/hotes` `{ email }` → `{ hote }`
(compte créé au besoin) ; `DELETE /api/admin/hotes/:compte` → 204 (rôle joueur ; 403 pour un admin ; ses parties en attente restent gérables par
l'admin) ;
`POST /api/admin/parties/:id/arreter` → `{ partie }` (état `arretee`) ;
`PUT /api/admin/scenarios/:scenario[?visibilite=prive|hotes|public]` (scénario complet, validé par le schéma puis le
vérificateur, stocké dans D1 ; visibilité conservée si absente, `prive` à la création) → `{ scenario: { id, fiche, visibilite } }`
(400 `requete_invalide` avec les erreurs dans `details`) ;
`GET /api/admin/ia` (`{ jour, fournisseur, modele, appels, secours, neurones, coutEstime, plafonds, parFournisseur }` :
`coutEstime` en euros (estimation, Workers AI compté comme hors quota gratuit), `neurones` = neurones Workers AI du jour ;
`parFournisseur` = `{ "workers-ai": { appels, jetonsEntree, jetonsSortie, neurones, coutEstime, parties }, … }`, la clé
`secours` comptant les réponses servies sans IA).

### Jeu (lot B, relayé au Durable Object)

| Route | Corps | Réponse |
|---|---|---|
| `GET /api/parties/:id/etat` | — | `vueJoueur` |
| `POST /api/parties/:id/actions` | `{ type: "deplacer", lieu }` · `{ type: "fouiller", element }` · `{ type: "interroger", personnage }` · `{ type: "special", cible? }` | `{ resultat, vue: vueJoueur }` |
| `POST /api/parties/:id/questions` | `{ personnage, texte?, indice? }` (question libre et/ou indice montré) | `{ reponse: { texte, cede?, avis? }, questionsRestantes, vue }` (`avis` : message à afficher quand un plafond d'IA est atteint) |
| `POST /api/parties/:id/indices/:indice/donner` | `{ a: compteId }` | `{ vue }` (on le perd) |
| `POST /api/parties/:id/indices/:indice/montrer` | `{ a: compteId }` | `{ vue }` (on le garde) |
| `GET /api/parties/:id/messages` | `?avec=compteId` | `{ conversations, messages }` |
| `POST /api/parties/:id/messages` | `{ a: compteId, texte }` | `{ message }` |
| `POST /api/parties/:id/vote` | `{ crimes: { crimeId: { coupable: personnageId, justification } } }` (une réponse par crime de `vote.crimes`) ; à un seul crime, `{ coupable, justification }` reste accepté | `{ vote }` (modifiable jusqu'à l'heure limite) |
| `GET /api/parties/:id/revelation` | — | `revelation` (403 tant qu'elle n'est pas ouverte) |
| `POST /api/parties/:id/avancer` | — | `{ tour, phase, etat, prochainTourLe }` ; hôte de la partie ou admin (403 sinon), quel que soit le rythme : passe tout de suite au tour suivant, ou au dernier tour clôt le vote (révélation) ; 409 `action_impossible` si la partie est finie ou si le vote est déjà clos |

Interroger coûte 1 action et ouvre un interrogatoire de `questionsParInterrogatoire` questions avec ce personnage,
valable jusqu'à la fin du tour ou jusqu'à un déplacement. Un déplacement mène en 1 action à n'importe quelle pièce
atteignable par les liaisons sans traverser une pièce verrouillée.

`vueJoueur` (tout ce que ce joueur a le droit de voir, rien de plus) :

```json
{
  "partie": { "id": "K7RX", "titre": "Le Manoir Grévin", "etat": "en_cours", "phase": "jeu", "tour": 2, "nbTours": 3,
              "prochainTourLe": 1795800000000, "ton": "humour", "mode": "suspects", "voteLimite": null,
              "rythme": "auto", "hote": false },
<<<<<<< HEAD
  "moi": { "compteId": "c_…", "pseudo": "Julie", "identite": { "prenom": "Julie", "nom": "Morel", "genre": "f" }, "lieu": "hall", "site": "manoir", "actionsRestantes": 2,
           "personnage": { "id": "heloise", "nom": "Héloïse Grévin", "presentation": "…", "role": "suspect",
=======
  "moi": { "compteId": "c_…", "pseudo": "Julie", "identite": { "prenom": "Julie", "nom": "Morel", "genre": "f" }, "lieu": "hall", "actionsRestantes": 2,
           "personnage": { "id": "heloise", "nom": "Héloïse Grévin", "presentation": "…", "role": "suspect", "coupableDe": [],
>>>>>>> 38e9590 (Jeu, contrat : plusieurs crimes et vérités tirées au sort)
                           "sait": ["…"], "objectifSecret": "…", "actionSpeciale": null },
           "interrogatoire": { "personnage": "albert", "questionsRestantes": 2 } },
  "plan": { "l": 12, "h": 11, "theme": "illustre",
            "sites": [ { "id": "manoir", "nom": "Le manoir", "description": null, "l": 12, "h": 11, "entree": "hall" } ],
            "lieux": [ { "id": "hall", "nom": "Hall", "site": "manoir", "plan": { "x": 4, "y": 4, "l": 4, "h": 4 }, "liaisons": ["salon"],
                         "explore": true, "verrouille": false,
                         "elements": [ { "id": "hall-console", "nom": "Console", "type": "console", "zone": { "x": 40, "y": 15, "l": 30, "h": 18 }, "fouille": false } ] } ] },
  "presents": [ { "id": "albert", "nom": "Albert", "lieu": "hall", "joueur": null },
                { "id": "edmond", "nom": "Edmond Varenne", "lieu": "salon", "joueur": { "compteId": "c_…", "pseudo": "Marc" } } ],
  "personnages": [ { "id": "albert", "nom": "Albert", "presentation": "…", "portrait": { "teinte": "#5b5f66", "traits": "…" },
                     "joueur": null } ],
  "indices": [ { "id": "lettre-brulee", "nom": "Lettre à moitié brûlée", "texte": "…", "origine": "fouille", "tour": 1, "de": null } ],
  "messagesNonLus": 1,
  "journal": { "dernierTour": 1, "nonLu": true },
  "vote": { "ouvert": false, "limite": null, "monVote": null, "votants": 0, "inscrits": 2,
            "crimes": [ { "id": "principal", "nom": "Le meurtre de Victor", "question": "Qui a tué Victor ?" } ] }
}
```

Noms : tous les textes et noms de la vue (`nom` des personnages, présentations, `sait`, indices, journal, révélation)
arrivent repères remplacés ; un rôle joué porte l'identité de son joueur (`moi.identite` : `null` hors `fiche.identites`).

Sites : `plan.sites` liste les lieux principaux dans l'ordre du scénario (`l`, `h` : taille de leur plan ; `entree` :
salle d'arrivée), `plan.lieux[].site` et `moi.site` les relient ; un scénario sans `sites` a un seul site implicite
`principal` (`nom: null`, taille `plan.l` × `plan.h`). `deplacer` vers une salle d'un autre site passe par son entrée
(1 action) ; le résultat porte alors `site` (id du site d'arrivée) et un texte qui le nomme. Voisinage et sites :
`sitesDe`, `siteDe`, `voisins` (`site/commun/contrat.js`).

Règles de visibilité : les joueurs sont visibles partout ; un personnage de l'IA n'est visible que dans la pièce du joueur
(ou à sa dernière position vue) ; `personnages` est la distribution publique du décor (tous les personnages, sans
position : portraits, liste du vote) ; les éléments d'une pièce ne sont listés qu'une fois la pièce explorée ; un indice
falsifié a la même forme qu'un vrai.

`partie.rythme` reprend le réglage de la partie ; `partie.hote` vaut `true` pour l'hôte de la partie (bouton « tour
suivant »). En rythme `hote`, `prochainTourLe` et `voteLimite` valent `null`.

`moi.personnage.role` vaut `coupable` pour le joueur qui a reçu le coupable d'au moins un crime tiré (sa fiche `sait`
reprend alors ses propres secrets), `suspect` sinon ; `moi.personnage.coupableDe` = `[ { id, nom } ]`, les crimes qu'il a
commis (vide pour un suspect). `vote.crimes` liste les questions du vote (crime unique d'un scénario à un crime : id
`principal`, nom `fiche.victime` ou titre, question « Qui est le coupable ? ») ; `vote.monVote` = `{ crimes: { crimeId:
{ coupable, justification } }, coupable, justification }` (les deux derniers : ceux du premier crime) ; `votants` compte
les joueurs ayant répondu à tous les crimes. Le tirage des variantes n'apparaît dans aucune réponse avant la révélation. `actionSpeciale` = `{ id, nom, description, usagesRestants }` ou `null`.
`GET …/messages` → `conversations: [ { compteId, pseudo, nonLus, dernier: { texte, le, deMoi } } ]`, `messages: [ { id, de, a,
texte, le, tour } ]` (fil avec `avec`, marqué lu). Donner ou montrer un indice et écrire sont gratuits ; le vote est ouvert
pendant le dernier tour (`phase: "vote"`). À l'heure limite ou dès que tous les joueurs restants ont voté, la phase passe
à `cloture` (votes clos, toute action refusée en 409 `action_impossible`) le temps que l'IA écrive la révélation, puis à
`revelation`.

`revelation` = `{ crimes: [ { id, nom, question, coupable: { id, nom, compteId, mobile, modeOperatoire }, chronologie,
votes: [ { compteId, pseudo, coupable, justification, juste, note } ] } ],
coupable, votes, commentaire, chronologie: [ { heure, lieu, nomLieu, personnage, fait } ],
recaps: [ { compteId, pseudo, personnage, actions: [ { tour, type, cible } ], indices: [ { id, nom } ], echanges: [compteId] } ],
titres: [ { id, nom, compteId } ], scores: [ { compteId, total, detail: { bonCoupable, justification, objectif, trompes },
parCrime: { crimeId: { bonCoupable, justification, trompes } } } ] }`. Les points se comptent par crime (`detail` = somme ;
`objectif` d'un coupable : avoir trompé au moins la moitié des autres votants sur l'ensemble de ses crimes).
`coupable`, `votes` et `chronologie` à la racine reprennent ceux du premier crime.
Titres : `fin-limier`, `meilleur-menteur`, `fausse-piste`. Barème : `POINTS` de `worker/src/moteur/revelation.js` (note de
justification de 0 à 5 par `ia.juger`).

### Alertes et journal (lot F)

`GET /api/parties/:id/journal` → `{ tours: [ { tour, recit, evenements, messagesDePersonnages } ], alertes: { email, notif } }`
(récits de ce joueur, réglage de ses alertes pour cette partie ; inscrits seulement) ;
`PATCH /api/parties/:id/alertes` `{ email?, notif? }` (booléens) → `{ alertes: { email, notif } }` ;
`GET /api/desinscription?jeton=…` (lien de chaque e-mail, jeton `<partie>.<compte>.<HMAC-SHA256>`) → page HTML sans script
(200 : e-mails de la partie coupés ; 400 : lien invalide). La clé HMAC est tirée par le Worker et gardée dans la table D1
`configuration`. Notifications web (`notif`) : réglage enregistré, aucun envoi en V1.

## Durable Object `Partie`

Une instance par partie (`env.PARTIE.idFromName(partieId)`), appelée en RPC par le Worker, seule à écrire l'état de jeu
(stockage SQLite du Durable Object). Méthodes :

- `initialiser({ partie: { id, titre, scenario, hoteId }, scenario, joueurs: [ { compteId, pseudo, personnage?, identite? } ], reglages, maintenant })`
  → `{ prochainTourLe }` (`scenario` : contenu complet ; `reglages` : ceux de `resumePartie` ; idempotent : une partie
  déjà initialisée renvoie son échéance). Au lancement, une variante par crime est tirée (graine de la partie, `etat.tirage`
  = `{ crimeId: varianteId }`) et la partie garde le scénario projeté sur ce tirage (une variante par crime, indices et
  événements des variantes non tirées retirés, identités appliquées) ;
- `vue(compteId)` → `vueJoueur` ;
- `agir(compteId, demande)` → `{ resultat, vue }`, où `demande` reprend le corps des routes de jeu avec `{ route, … }` ;
- `avancer(maintenant)` → prochaine échéance (ms) ou `null` (partie finie) ; appelé par la tâche planifiée quand
  `parties.prochain_tour_le` est échu, il applique le tour, fait écrire les récits (module ia) et rend la main au lot F
  pour les alertes ;
- `forcer(maintenant)` → `{ tour, phase, etat, prochainTourLe }` : l'échéance du tour courant devient `maintenant`,
  puis même effet qu'`avancer` (tour suivant, ou clôture du vote au dernier tour) ; récits et révélation partent dans
  l'alarme ; appelé par `POST /api/parties/:id/avancer` ;
- `journal(compteId)` → `{ tours: [ { tour, recit, evenements, messagesDePersonnages } ] }` (marque le journal lu ; lu par
  la route du lot F) ;
- `quitter(compteId)` → `{ parti: true }` (idempotent) : appelé par le lot A pour chaque partie en cours, avant
  d'anonymiser le compte (sa participation reste dans D1) ; le joueur devient « Joueur parti », son personnage reste en place, il ne compte plus dans « tous
  ont voté » et ne reçoit plus ni récit ni message ;
- `exporter()` → `{ etat, scenarioId }` (réservé à l'administration et aux tests, jamais exposé à un joueur).

Une erreur métier n'est pas levée à travers le RPC : la méthode renvoie `{ erreur: { code, message } }`, que `jeu.js`
transforme en réponse d'erreur. `agir` renvoie la réponse de la route (`{ resultat, vue }` pour `actions`, `{ reponse,
questionsRestantes, vue }` pour `questions`, `{ vue }` pour donner / montrer, `{ message }`, `{ vote }`, `revelation`) ;
`route` vaut `actions`, `questions`, `donner`, `montrer`, `messages`, `lire_messages`, `vote` ou `revelation`. Le Durable
Object programme son alarme à chaque échéance (tour suivant ou finale) : c'est elle qui fait avancer la partie et écrire
les récits (au plus 4 en parallèle) ; la tâche planifiée (`avancer`) reste un filet de secours. Si un joueur appelle `vue`,
`agir` ou `journal` après l'échéance, le tour avance d'abord et les récits partent dans l'alarme. Après chaque tour (et une fois à la révélation), le
Durable Object appelle `apresTour(env, partie, recits)` d'`alertes.js` (lot F) avec `partie` = `{ id, titre, etat, phase,
tour, nbTours, prochainTourLe, joueurs: [ { compteId, pseudo, parti } ] }` et `recits` = `[ { compteId, pseudo, tour, texte } ]`.

La logique est dans des fonctions pures (`worker/src/moteur/`), testables sous Node sans Cloudflare :
`partie.js` ne fait que fournir le stockage à `moteur/deroulement.js` (appels à l'IA, finale, mise à jour de D1). Le hasard passe par un générateur à graine
(stockée dans l'état) pour rejouer une partie à l'identique.

## Module ia (lot C)

`creerIA(env, { fournisseur? })` (`worker/src/ia/index.js`) renvoie :

- `repondre(personnage, contexte, question)` → `{ texte, cede?, avis?, source }` ; `contexte` ne contient que ce que le
  personnage sait (fiche, faits dont il est témoin, mémoire des échanges avec ce joueur, indice montré) ; `personnage`
  (`{ id, nom, caractere, secours, garde }`) porte en plus `garde` = `{ interdits, coupables, noms }` (motifs interdits du
  scénario, `coupables` : noms des coupables de toutes les variantes de tous les crimes hors ce personnage, noms des
  personnages), réservé au contrôle de sortie et jamais envoyé au modèle ;
- `raconter(type, contexte)` → `{ texte, source }` ; `type` : `recit` (récit du tour d'un joueur), `revelation` ;
- `juger(contexte)` → `{ note, commentaire, source }` (justification de vote d'un crime, indices cités).

Les contextes sont construits par le moteur (`worker/src/moteur/contextes.js`) : `contextePersonnage` (`personnage`
avec `sait`, `cache`, `objectifSecret`, `secours` ; `temoin`, `memoire`, `indiceMontre`, `cede` (secrets cédés devant
l'indice montré), `interlocuteur`, `ton`, `bavard`), `contexteRecit` (`faits`, `croises`, `evenements`, `joueur`, `ton`),
`contexteRevelation` (`crimes` tirés : nom, question, coupable, mobile, mode opératoire ; votes par crime) et
`contexteJugement` (`type` : `justification` d'un `crime` ou `objectif`, `bareme: 5`) : seuls à contenir la vérité, celle
du tirage de la partie, construits après la clôture des votes. Chaque contexte porte `appel: { partie, compte }` (décompte des plafonds, jamais
envoyé au modèle).

Fournisseur par `env.IA_FOURNISSEUR` (`workers-ai`, `gemini`, `claude`, `simulee`), modèle par `env.IA_MODELE`.
Contrôle de sortie (secrets interdits du scénario), plafonds (table D1 `ia_usage`) et réponses de secours du scénario
sont dans ce module : au-delà d'un plafond ou en cas d'échec, la réponse de secours est renvoyée (`source: "secours"`),
le jeu reste jouable. `iaSimulee()` sert aux tests.

## E-mails (lots A et F)

Envoi par l'API Brevo (`BREVO_API_KEY`, secret du Worker), expéditeur `env.EMAIL_FROM` / `env.EMAIL_NOM`. Un seul module
`worker/src/email.js` : `envoyerEmail(env, { a, sujet, texte, html })` → `{ envoye }` (lève `ErreurApi` si la clé manque ou
si Brevo refuse). `env.EMAIL_MODE` : `test` (défaut) = envoi aux seuls comptes `admin`, les autres sont journalisés et
ignorés sans erreur ; `ouvert` = envoi normal ; `console` = développement local, contenu journalisé. E-mails : code de connexion, lancement de partie,
récit du tour et révélation (`apresTour`, `alertes.js`) : au plus un par jour calendaire (Europe/Paris) et par partie et par
joueur (`participations.dernier_email_le`), si `alerte_email` = 1, jamais au « Joueur parti », aucun en durée Soirée ;
chacun porte le lien du journal (ou de la révélation) et le lien de désinscription signé.

## Thème (lot D)

Le moteur et les scénarios ne connaissent que des identifiants (`lieu`, `element.type`, `personnage`) et des rectangles
(`plan`, `zone`). Le thème (`site/themes/<id>/`) dessine plan, pièces, éléments par type, portraits, couleurs et sons.
Un nouveau thème (pixel art) se branche par `habillage.theme` sans toucher au moteur ni aux scénarios.
