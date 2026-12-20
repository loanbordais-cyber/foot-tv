# Foot à la télé

Appli web perso : les matchs des 5 grands championnats (et de Rennes et du Real Madrid), la chaîne qui les diffuse, les scores et les classements en direct.

- Programme TV : programmefoot.com, récupéré chaque heure par GitHub Actions (`scripts/update.mjs` → `data/programme.json`).
- Scores et classements : API publique d'ESPN, lue directement par le téléphone.
- Hébergement : GitHub Pages. Tout est gratuit.
