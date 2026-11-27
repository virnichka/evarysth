-- Plafonds anti-abus génériques (ex. envois de code par adresse IP) : une ligne par événement, purgée après une heure.
-- `cle` ne contient jamais de donnée personnelle en clair (adresse IP hachée).
CREATE TABLE limites (
  cle TEXT NOT NULL,
  le INTEGER NOT NULL
);
CREATE INDEX limites_cle ON limites (cle, le);
