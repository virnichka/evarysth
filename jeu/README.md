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
- E-mails : `EMAIL_MODE = "test"` (`worker/wrangler.toml`) n'écrit qu'aux administrateurs ; `"ouvert"` pour tous.
  En local : `--var EMAIL_MODE:console` affiche les codes dans le terminal de `wrangler dev`.
- Tests : `test/outils/d1.mjs` (faux D1 sur `node:sqlite`, migrations appliquées) et `test/outils/api.mjs` (banc
  d'essai : faux Durable Object, Brevo simulé, clients connectés) servent à tous les lots.
