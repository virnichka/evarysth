# Evarysth — consignes pour Claude

**Ce dépôt contient DEUX projets indépendants. Identifie le bon dès la demande, puis reste dedans.**

| Projet | Où | Consignes (chargées à la demande) | Déploiement |
|---|---|---|---|
| **Boutique 3D** (evarysth.fr) : pièces imprimées, sur-mesure, paiement, fabrication | racine : `assets/`, `tools/`, `worker/`, `docs/`, `index.html`, `produits/`, `univers/`, `catalogue/`, `fabrication/` | `.claude/rules/boutique.md` | GitHub Pages (`pages.yml`), `worker.yml` |
| **Jeu d'enquête** (jeu.evarysth.fr) : jeu entre amis sur téléphone, IA | `jeu/` uniquement | `jeu/CLAUDE.md` | `jeu.yml` (Cloudflare Pages + Worker) |

- Demande sur le jeu (enquête, scénario, partie, personnage, IA, indices) : travaille seulement dans `jeu/` et lis `jeu/CLAUDE.md` ; ne touche pas à la boutique.
- Demande sur la boutique (produit, 3D, prix, catalogue, commande, STL, photos) : lis `.claude/rules/boutique.md` s'il n'est pas déjà chargé ; ne touche pas à `jeu/`.
- Les deux ont chacun un `worker/` : `worker/` (racine) = boutique ; `jeu/worker/` = jeu. Ne pas les confondre.
- Demande ambiguë (ni l'un ni l'autre n'est nommé) : pose une seule question courte avant de lire du code.
- Ne mélange jamais les deux dans une même PR.
- **Docs** : décrire l'état actuel au présent ; pas de journal de chantier, de phases ni de plans dans le dépôt (git garde l'historique).

## Économie de tokens (toujours)
- Ne lis jamais un fichier en entier : `grep -n` puis `sed -n a,bp` sur le passage utile.
- Pas d'exploration générale du dépôt : ce fichier décrit ce qu'il faut savoir.
- Images = très coûteuses. Analyse les STL en chiffres, pas en rendus.
- Si une info manque, choisis une valeur raisonnable et signale-la à la fin, sans t'arrêter pour demander.

## Mise en ligne (autorisée par le propriétaire, sans redemander)
Chaque push sur `main` republie la boutique (GitHub Pages, `.github/workflows/pages.yml`) ; le jeu se déploie par `jeu.yml` quand `jeu/` change.
Une fois le travail vérifié : push de la branche, PR vers `main`, fusion en squash, puis
contrôle que le workflow « Publier le site » réussit et que le site en ligne sert la nouvelle
version (seulement si la boutique est touchée : un changement limité à `jeu/`, `.claude/` ou `CLAUDE.md` ne la republie pas).
**CI sans gaspiller de tokens** : suivre l'état par `gh run list --branch <b> --json name,status,conclusion` (jamais le journal complet) ; ne lire un journal (`gh run view --log-failed`, fin seulement) que si un contrôle est rouge. Les contrôles du jeu ne tournent que si `jeu/` change ; `geometrie` tourne sur toute PR (obligatoire) mais passe en quelques secondes si rien de 3D n'est touché. Après la fusion d'une PR, supprimer sa branche de travail (sur GitHub). Avant d'ouvrir la PR, se mettre à jour sur `main` (d'autres sessions publient en
parallèle) et éviter les doublons de produit. Si le déploiement échoue, corriger et republier.
Le contrôle `geometrie` (workflow « Contrôles de géométrie ») est obligatoire pour fusionner sur `main` : il doit être
vert sur la PR. Ne jamais remettre de filtre `paths` sur son déclencheur `pull_request` (une PR resterait bloquée).
