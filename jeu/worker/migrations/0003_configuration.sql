-- Valeurs de configuration propres au Worker, tirées par lui-même (jamais dans le dépôt) :
-- secret_desinscription = clé HMAC des liens de désinscription des e-mails (lot F).
CREATE TABLE configuration (
  cle TEXT PRIMARY KEY,
  valeur TEXT NOT NULL
);
