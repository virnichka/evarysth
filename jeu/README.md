# Evarysth — Enquêtes

Jeu d'enquête entre amis, sur téléphone, publié sur **jeu.evarysth.fr** (Cloudflare Pages + Worker), entièrement séparé
de la boutique evarysth.fr. Consignes de développement : `CLAUDE.md` ; contrats : `docs/contrats.md` ;
format des scénarios : `docs/scenario.md`.

| Dossier | Contenu |
|---|---|
| `site/` | Pages du jeu (statiques, sans compilation) ; `site/commun/contrat.js` partagé avec le Worker |
| `functions/api/` | Relais Pages → Worker (`/api/*`) |
| `worker/` | Worker `evarysth-jeu-api` : API, Durable Object `Partie`, tâche planifiée, migrations D1 |
| `schema/`, `scenarios/` | Schéma des scénarios, scénario d'exemple, décors publics |
| `test/` | `node --test` |

## Interface (`site/`)

Application d'une page en modules ES, sans compilation : `index.html` charge `app/main.js`, qui route par chemin
(`/`, `/p/<code>`, `/partie/<code>/plan`… ; table dans `app/routes.js`, un module par écran dans `app/ecrans/`).
Tout passe par l'API du contrat (`app/api.js`) ; le DOM est construit par `app/dom.js` (texte toujours inséré comme
texte, jamais de HTML brut : la CSP de `_headers` interdit scripts en ligne et `eval`).

- **Thème** : `themes/<id>/` fournit `dessinerPlan`, `scenePiece`, `portrait`, `teinte`, `ambiance` et sa feuille de
  style (jetons de couleur et de police, clair et sombre). Les écrans n'appellent que cette interface : un autre thème
  (pixel art) remplace le dossier. Thème actuel : `illustre` (plan SVG à partir des rectangles `plan`, meubles par
  `type` d'élément, portraits à partir de `portrait.teinte` et `traits`).
- **Démonstration** : `?demo` dans l'adresse (et seulement alors) remplace l'API par `demo/api.js`, fausse API du
  navigateur conforme au contrat, avec le décor public du manoir (`demo/decor.js`, copie vérifiée par les tests) et des
  données inventées (coupable et chronologie sans lien avec le vrai scénario). Bandeau « Tour suivant » pour avancer.
- **Local** : servir `site/` en renvoyant `index.html` pour toute adresse inconnue (`npx wrangler@4.153.0 pages dev
  site`), puis ouvrir `/?demo`.

Ressources Cloudflare : Pages `evarysth-jeu`, Worker `evarysth-jeu-api`, base D1 `evarysth-jeu-db`.
Adresse : enregistrement CNAME `jeu` chez OVH vers le sous-domaine `pages.dev` du projet.

Secrets d'Actions du jeu : `JEU_CLOUDFLARE_API_TOKEN` (jeton Cloudflare propre au jeu, droits du compte :
Workers Scripts, D1 et Cloudflare Pages en écriture, Account Settings en lecture ; utilisateur : User Details et
Memberships en lecture) et `JEU_BREVO_API_KEY` (clé Brevo, recopiée dans le Worker). `CLOUDFLARE_ACCOUNT_ID` est commun
avec la boutique.

## Administration

- Premier administrateur : `node jeu/outils/designer-admin.mjs <email>` (ensuite, hôtes par `POST /api/admin/hotes`).
- Scénario complet (hors dépôt, ex. `scenarios/prives/`) : `node jeu/outils/charger-scenario.mjs <fichier.json>
  [--visibilite=prive|hotes|public]`, ou `PUT /api/admin/scenarios/:id`.
  Avant : `node jeu/outils/verifier-scenario.mjs <fichier.json> [--simuler]` (schéma, vérificateur, parties simulées).
- Les deux outils écrivent dans D1 par `npx wrangler@4.153.0 d1 execute evarysth-jeu-db --remote` (`--local` : base de
  `wrangler dev` ; `--essai` : rien n'est exécuté).
- Tester à son rythme : à la création, rythme « Par l'hôte » (aucune échéance) ; l'hôte lance chaque tour depuis la
  partie (« Tour suivant », puis « Clore le vote »). Quel que soit le rythme, l'hôte (sur le plan) et l'admin (page
  `/admin`, par code de partie) peuvent avancer sans attendre : `POST /api/parties/:id/avancer`.
- E-mails : `EMAIL_MODE = "test"` (`worker/wrangler.toml`) n'écrit qu'aux administrateurs ; `"ouvert"` pour tous.
  En local : `--var EMAIL_MODE:console` affiche les codes dans le terminal de `wrangler dev`.
- Tests : `test/outils/d1.mjs` (faux D1 sur `node:sqlite`, migrations appliquées) et `test/outils/api.mjs` (banc
  d'essai : faux Durable Object, Brevo simulé, clients connectés) servent à tous les lots.
