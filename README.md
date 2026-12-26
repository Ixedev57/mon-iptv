# Mon IPTV

Lecteur IPTV (Xtream Codes) pour Windows et Mac, pensé pour le sport.

- **Direct** : lecture des chaînes, bascule automatique de format (HEVC, AC3…) et de qualité si une chaîne coupe.
- **Programme sport** : grille construite à partir du guide TV de l'abonnement, filtrée par sport et championnat, chaînes de ton pays en premier.
- **Scores** : foot, basket, tennis, hockey en direct (buteurs, stats d'équipe, top joueurs NBA), retard réglable pour ne rien gâcher.
- **Films et séries** : reprise de la lecture, badge « Vu », favoris, choix de la langue et des sous-titres.
- **Découvrir** : 5 questions sur ton envie du moment, 5 idées de films ou de séries de ton abonnement.
- **Mise à jour en un clic** : l'appli vérifie les versions publiées ici et se met à jour toute seule.

Aucun identifiant ni adresse de serveur n'est dans ce code : on se connecte dans l'appli, et les identifiants sont chiffrés sur chaque ordinateur.

## Installer

Demande la dernière version complète (Windows ou Mac) à la personne qui t'a donné l'appli. Ensuite, les mises à jour se font depuis l'appli : un bouton apparaît en bas à gauche.

Sur Mac, au premier lancement : Réglages Système → Confidentialité et sécurité → « Ouvrir quand même ».

## Développer

```sh
npm install
npx electron .
```

La conversion vidéo utilise [FFmpeg](https://ffmpeg.org) : place l'exécutable dans `ffmpeg/` (non versionné) ou installe-le sur le système.

## Publier une mise à jour

1. Monter `version` dans `package.json`.
2. Construire l'appli (`@electron/packager`) et copier `resources/app.asar` dans `update/app.asar`.
3. Mettre à jour `update/latest.json` (version, taille, empreinte sha256, notes ; `electron` = version majeure d'Electron).

Les applis installées lisent `update/latest.json` et proposent la mise à jour toutes seules.
