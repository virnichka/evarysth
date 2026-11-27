# Jeu d'enquête (jeu.evarysth.fr) — consignes pour Claude

Cahier des charges : https://claude.ai/artifact/MtCVbS8PRotGDvXB9G1mNZ (document claude.ai, à lire avec les outils Docs).
Jeu séparé de la boutique : rien hors de `jeu/` et `.github/workflows/jeu.yml` sans accord du chef de projet ;
la boutique (`worker/`, Worker `evarysth-checkout`, `evarysth-admin`, bucket `evarysth-stl`) n'est jamais touchée.
Ressources Cloudflare du jeu : nom `evarysth-jeu-…` (Pages `evarysth-jeu`, Worker `evarysth-jeu-api`, D1 `evarysth-jeu-db`).

- **Contrats** : `docs/contrats.md` (API, vue joueur, Durable Object, modules) ; constantes dans `site/commun/contrat.js`
  (importé par le Worker et le front). Changer un contrat = PR à part.
- **Scénarios** : `docs/scenario.md`, schéma `schema/scenario.schema.json`. Aucune solution dans le dépôt (public) :
  seuls `scenarios/exemple.json` et les décors `*.public.json`.
  **Tout nouveau scénario** est écrit pour les identités réelles des joueurs : `fiche.identites: true`, rôles jouables
  avec `role` et `identite` par défaut, noms et accords par repères (`docs/scenario.md`, « Identités des joueurs »),
  rôles jouables par un homme comme par une femme. Complet dans `scenarios/prives/<id>.json` (ignoré par git), décor
  public `scenarios/<id>.public.json` en PR ; contrôle `node outils/verifier-scenario.mjs <fichier> --simuler` (zéro
  erreur) ; mise en base `node outils/charger-scenario.mjs <fichier>` (accès Cloudflare requis, sinon confier le fichier
  au chef de projet).
- **Code** : front sans compilation dans `site/` (Pages) ; relais `functions/api/` ; Worker `worker/src/` (un module par
  lot, routes déclarées par `export const routes`) ; logique de jeu en fonctions pures (`worker/src/moteur/`), testables
  sans Cloudflare ; `partie.js` (Durable Object) et `index.js` seuls importent `cloudflare:*`.
- **IA** : `docs/ia.md` (fournisseurs, modèle, plafonds, garde-fous) ; module `worker/src/ia/`.
- **Base** : migrations `worker/migrations/NNNN_nom.sql` (jamais modifier une migration publiée, en ajouter une) ;
  secrets tirés par le Worker lui-même (clé des liens de désinscription) dans la table `configuration`.
- **Tests** : `cd jeu && node --test` (sans dépendance), workflow « Jeu (tests et déploiement) » sur chaque PR.
  Local : `npx wrangler@4.153.0 dev` dans `worker/` (sans le bloc `[ai]`, l'IA distante demande un jeton).
- **Test de bout en bout** : `node outils/e2e.mjs` (job `e2e` de `jeu.yml`, < 5 min ; `--garder` laisse le banc ouvert,
  `E2E_VERBEUX=1` montre les journaux). Banc local : Worker (`wrangler dev`, config générée sans `[ai]`, `IA_FOURNISSEUR=simulee`,
  `EMAIL_MODE=console` : le code de connexion se lit dans le journal du Worker, mode refusé si `BREVO_API_KEY` existe ;
  `MODE_TEST=1` : horloge `POST /api/test/avancer`, 404 sans elle) + Pages (`wrangler pages dev site`, liaison `API`) + D1
  migré + `scenarios/exemple.json`. Parcours (`outils/e2e-parcours.mjs`, Playwright, hôte et ami en 360 × 780) : Soirée
  complète jusqu'à la révélation, puis partie de 3 jours menée par la seule tâche planifiée ; échoue sur une erreur de
  console ou si une réponse servie avant la révélation contient la vérité du scénario.
- **Déploiement** : chaque push sur `main` touchant `jeu/` (workflow `jeu.yml`). Secrets : coffres Cloudflare / GitHub.
- **Plusieurs sessions Claude** travaillent en parallèle : les chantiers en cours (règles retenues, étapes, fichiers
  touchés) sont suivis dans les issues GitHub du dépôt (titre « Chantier jeu : … »). Avant de commencer, lire les issues
  ouvertes, éviter les fichiers d'un chantier en cours, et mettre à jour l'issue de son propre chantier à chaque PR.
- Textes en français, ton du jeu ; docs au présent, sans journal de chantier.
