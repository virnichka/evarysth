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
