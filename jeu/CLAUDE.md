# Jeu d'enquête (jeu.evarysth.fr) — consignes pour Claude

Cahier des charges : https://claude.ai/artifact/MtCVbS8PRotGDvXB9G1mNZ (document claude.ai, à lire avec les outils Docs).
Jeu séparé de la boutique : rien hors de `jeu/` et `.github/workflows/jeu.yml` sans accord du chef de projet ;
la boutique (`worker/`, Worker `evarysth-checkout`, `evarysth-admin`, bucket `evarysth-stl`) n'est jamais touchée.
Ressources Cloudflare du jeu : nom `evarysth-jeu-…` (Pages `evarysth-jeu`, Worker `evarysth-jeu-api`, D1 `evarysth-jeu-db`).

- **Contrats** : `docs/contrats.md` (API, vue joueur, Durable Object, modules) ; constantes dans `site/commun/contrat.js`
  (importé par le Worker et le front). Changer un contrat = PR à part.
- **Scénarios** : `docs/scenario.md`, schéma `schema/scenario.schema.json`. Aucune solution dans le dépôt (public) :
  seuls `scenarios/exemple.json` et les décors `*.public.json`.
- **Code** : front sans compilation dans `site/` (Pages) ; relais `functions/api/` ; Worker `worker/src/` (un module par
  lot, routes déclarées par `export const routes`) ; logique de jeu en fonctions pures (`worker/src/moteur/`), testables
  sans Cloudflare ; `partie.js` (Durable Object) et `index.js` seuls importent `cloudflare:*`.
- **IA** : `docs/ia.md` (fournisseurs, modèle, plafonds, garde-fous) ; module `worker/src/ia/`.
- **Base** : migrations `worker/migrations/NNNN_nom.sql` (jamais modifier une migration publiée, en ajouter une) ;
  secrets tirés par le Worker lui-même (clé des liens de désinscription) dans la table `configuration`.
- **Tests** : `cd jeu && node --test` (sans dépendance), workflow « Jeu (tests et déploiement) » sur chaque PR.
  Local : `npx wrangler@4.153.0 dev` dans `worker/` (sans le bloc `[ai]`, l'IA distante demande un jeton).
- **Déploiement** : chaque push sur `main` touchant `jeu/` (workflow `jeu.yml`). Secrets : coffres Cloudflare / GitHub.
- Textes en français, ton du jeu ; docs au présent, sans journal de chantier.
