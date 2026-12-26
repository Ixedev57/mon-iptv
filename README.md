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

Télécharge la dernière version dans [Releases](../../releases) :

- **Windows** : `Mon-IPTV-Windows.zip`, décompresse puis lance `Mon IPTV.exe`.
- **Mac** : `Mon-IPTV-Mac.zip`, décompresse, glisse « Mon IPTV » dans Applications. Au premier lancement : Réglages Système → Confidentialité et sécurité → « Ouvrir quand même ».

Ensuite, les mises à jour se font depuis l'appli (bouton en bas à gauche).

## Développer

```sh
npm install
npx electron .
```

La conversion vidéo utilise [FFmpeg](https://ffmpeg.org) : place l'exécutable dans `ffmpeg/` (non versionné) ou installe-le sur le système.

## Publier une mise à jour

1. Monter `version` dans `package.json`.
2. Construire l'appli (`@electron/packager`) et récupérer `resources/app.asar`.
3. Créer une release `vX.Y.Z` avec le fichier `app.asar` (et la ligne `electron: 45` dans le texte tant que la version d'Electron ne change pas).

Les applis installées proposent alors la mise à jour toute seules.
