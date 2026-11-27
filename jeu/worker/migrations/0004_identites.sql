-- Identité du joueur dans l'histoire, par partie (scénarios à fiche.identites) : JSON { prenom, nom, genre } ou NULL.
ALTER TABLE participations ADD COLUMN identite TEXT;
