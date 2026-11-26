-- Base D1 du jeu (evarysth-jeu-db) : comptes, connexion, parties, scénarios, consommation d'IA.
-- L'état d'une partie en cours (positions, indices, messages, votes) vit dans son Durable Object, pas ici.
-- Dates : millisecondes depuis l'époque Unix (Date.now()).

CREATE TABLE comptes (
  id TEXT PRIMARY KEY,                       -- identifiant aléatoire (jamais l'e-mail)
  email TEXT NOT NULL UNIQUE COLLATE NOCASE, -- en minuscules
  pseudo TEXT,                               -- affiché aux autres joueurs ; NULL tant qu'il n'est pas choisi
  role TEXT NOT NULL DEFAULT 'joueur' CHECK (role IN ('joueur', 'hote', 'admin')),
  reglages TEXT NOT NULL DEFAULT '{}',       -- JSON : préférences générales (thème, son…)
  cree_le INTEGER NOT NULL,
  vu_le INTEGER
);

-- Code de connexion à 6 chiffres : un seul actif par adresse, stocké haché.
CREATE TABLE codes (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  code_hash TEXT NOT NULL,
  expire_le INTEGER NOT NULL,
  essais INTEGER NOT NULL DEFAULT 0
);

-- Envois de code (anti-abus : 3 par heure et par adresse).
CREATE TABLE envois_codes (
  email TEXT NOT NULL COLLATE NOCASE,
  envoye_le INTEGER NOT NULL
);
CREATE INDEX envois_codes_email ON envois_codes (email, envoye_le);

-- Sessions : le cookie porte un jeton aléatoire, la base n'en garde que le hachage.
CREATE TABLE sessions (
  jeton_hash TEXT PRIMARY KEY,
  compte_id TEXT NOT NULL REFERENCES comptes (id) ON DELETE CASCADE,
  cree_le INTEGER NOT NULL,
  expire_le INTEGER NOT NULL,
  appareil TEXT
);
CREATE INDEX sessions_compte ON sessions (compte_id);

-- Scénarios jouables (avec leur solution) : uniquement ici, jamais dans le dépôt ni envoyés en entier au navigateur.
CREATE TABLE scenarios (
  id TEXT PRIMARY KEY,
  titre TEXT NOT NULL,
  fiche TEXT NOT NULL,                       -- JSON : partie publique (fiche du schéma)
  contenu TEXT NOT NULL,                     -- JSON : scénario complet (schéma jeu/schema/scenario.schema.json)
  proprietaire_id TEXT REFERENCES comptes (id) ON DELETE SET NULL,
  visibilite TEXT NOT NULL DEFAULT 'prive' CHECK (visibilite IN ('prive', 'hotes', 'public')),
  maj_le INTEGER NOT NULL
);

CREATE TABLE parties (
  id TEXT PRIMARY KEY,                       -- code d'invitation (ex. K7RX), adresse /p/<id>
  hote_id TEXT NOT NULL REFERENCES comptes (id),
  scenario_id TEXT NOT NULL REFERENCES scenarios (id),
  etat TEXT NOT NULL DEFAULT 'attente' CHECK (etat IN ('attente', 'en_cours', 'finie', 'arretee')),
  reglages TEXT NOT NULL,                    -- JSON : mode, duree, ton, difficulte, heureRecit, fuseau, maxJoueurs
  titre TEXT NOT NULL,
  cree_le INTEGER NOT NULL,
  lance_le INTEGER,
  prochain_tour_le INTEGER,                  -- échéance lue par la tâche planifiée (copie de celle du Durable Object)
  fini_le INTEGER
);
CREATE INDEX parties_echeance ON parties (etat, prochain_tour_le);
CREATE INDEX parties_hote ON parties (hote_id);

CREATE TABLE participations (
  partie_id TEXT NOT NULL REFERENCES parties (id) ON DELETE CASCADE,
  compte_id TEXT NOT NULL REFERENCES comptes (id) ON DELETE CASCADE,
  rejoint_le INTEGER NOT NULL,
  exclu INTEGER NOT NULL DEFAULT 0,
  alerte_email INTEGER NOT NULL DEFAULT 1,
  alerte_notif INTEGER NOT NULL DEFAULT 0,
  dernier_email_le INTEGER,                  -- au plus un e-mail de récit par jour et par partie
  PRIMARY KEY (partie_id, compte_id)
);
CREATE INDEX participations_compte ON participations (compte_id);

-- Consommation d'IA : plafonds par joueur, par partie et global, page d'administration.
CREATE TABLE ia_usage (
  jour TEXT NOT NULL,                        -- AAAA-MM-JJ (UTC, comme la remise à zéro Cloudflare)
  partie_id TEXT NOT NULL DEFAULT '',
  compte_id TEXT NOT NULL DEFAULT '',
  fournisseur TEXT NOT NULL,
  appels INTEGER NOT NULL DEFAULT 0,
  jetons_entree INTEGER NOT NULL DEFAULT 0,
  jetons_sortie INTEGER NOT NULL DEFAULT 0,
  cout_estime REAL NOT NULL DEFAULT 0,       -- neurones (Workers AI) ou euros (fournisseurs payants)
  PRIMARY KEY (jour, partie_id, compte_id, fournisseur)
);
