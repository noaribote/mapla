<div align="center">

# 📍 Maplà

**Carte interactive pour situer et partager des lieux avec GPS intégré.**

![Statut](https://img.shields.io/badge/optimisation-utilisation%20en%20voiture-green)
![Statut](https://img.shields.io/badge/statut-en%20cours%20de%20d%C3%A9veloppement-orange)
![Interface](https://img.shields.io/badge/interface-mobile%20first-278B73)

![Capture du site](image.png)

</div>

## Sommaire

- [Présentation](#présentation)
- [Fonctionnalités](#fonctionnalités)
- [Stack technique](#stack-technique)
- [Démarrage rapide](#démarrage-rapide)
- [Utilisation](#utilisation)
- [Configuration](#configuration)
- [Structure du projet](#structure-du-projet)
- [Publication](#publication)
- [Auteur et Licence](#auteur-et-licence)
- [Mention](#avertissement-relatif-a-lusage-de-lia)

## Présentation

Maplà est une carte web responsive qui affiche la position GPS de l’utilisateur et permet d’enregistrer, nommer et partager des lieux. Elle peut aussi calculer un itinéraire routier vers un lieu enregistré.

## Fonctionnalités

- Afficher une carte interactive avec les noms de lieux et les routes.
- Suivre la position GPS et recentrer la carte sur la position actuelle.
- Enregistrer des positions, leur attribuer un nom, puis les consulter ou les supprimer.
- Partager un lieu avec ses coordonnées et son horodatage dans un lien.
- Tracer un itinéraire routier vers un lieu enregistré et afficher la distance.
- Masquer ou afficher les noms sur la carte.
- Conserver les lieux enregistrés dans le stockage local du navigateur.

## Stack technique

| Partie | Technologies et rôle |
| --- | --- |
| Carte | Leaflet 1.9.4 pour l’affichage et les interactions cartographiques. |
| Fond de carte | Tuiles raster CARTO, avec données et attribution OpenStreetMap. |
| Géolocalisation | API Geolocation du navigateur en mode suivi. |
| Calcul d’itinéraire | Service de routage OSRM pour les trajets en voiture. |
| Interface | HTML, CSS responsive et JavaScript natif. |
| Icônes | Font Awesome chargé depuis un CDN. |
| Persistance | `localStorage` pour les lieux enregistrés. |

Les fonds CARTO, Leaflet, Font Awesome et le service OSRM sont des ressources externes. Leur disponibilité dépend de la connexion Internet et des services correspondants.

## Démarrage rapide

### Prérequis

- Un navigateur web récent.
- Une connexion Internet pour charger la carte, ses tuiles et les ressources externes.
- Une clé API CARTO configurée dans `config/api.json`.

### Lancer en local

Servez le dossier du projet avec un serveur web local, puis ouvrez son adresse dans le navigateur. Par exemple, avec Python :

```sh
python -m http.server 8000
```

Ouvrez <http://localhost:8000>. Le serveur doit permettre de charger `config/api.json` et les fichiers statiques. La géolocalisation du navigateur est généralement disponible sur `localhost` ou sur un site servi en HTTPS.

## Utilisation

Autorisez l’accès à la position pour afficher votre position sur la carte. Déplacez ou zoomez la carte librement; le bouton **Recentrer** revient à votre position GPS.

Le bouton **Marquer ma position** enregistre votre position actuelle. Cliquez sur un marqueur pour ouvrir ses informations : vous pouvez le nommer, le partager, le supprimer ou choisir **Y aller** pour afficher un itinéraire routier. Le bouton **Masquer les noms** permet de retirer les libellés de la carte.

Les lieux sont stockés dans le navigateur courant. Ils ne sont pas synchronisés entre appareils ou navigateurs. Un lien partagé transmet la position et, si elle existe, son nom et son heure d’enregistrement.

## Configuration

Créez `config/api.json` à la racine du projet et renseignez votre clé CARTO :

```json
{
  "CARTO_API_KEY": "votre-cle-api"
}
```

Ne publiez pas une clé privée dans un dépôt public. La carte et le routage dépendent aussi des services tiers CARTO et OSRM.

## Structure du projet

```text
.
├── assets/
│   ├── css/
│   │   ├── responsive.css       # Ajustements pour petits et grands écrans
│   │   └── style.css            # Styles de la carte et de l’interface
│   └── scripts/
│       └── map.js               # Carte, GPS, lieux enregistrés et itinéraires
├── exemple/                     # Exemples de README
├── config/
│   └── api.json                 # Clé API CARTO (à créer localement)
├── image.png                    # Capture d’écran
├── index.html                   # Point d’entrée de l’application
├── LICENSE
└── README.md
```

## Publication

Publiez les fichiers statiques du projet sur un hébergement web HTTPS et fournissez `config/api.json` avec une clé CARTO valide. Configurez les restrictions de la clé selon les possibilités offertes par CARTO. Un contexte HTTPS est requis pour la géolocalisation sur les sites publics.

## Auteur et Licence

**RIBOTE--MORAL Noa** : [Portfolio](https://noaribote.fr) · [LinkedIn](https://www.linkedin.com/in/ribote-noa)

Le projet est distribué sous licence MIT. Consultez le fichier [LICENSE](LICENSE) pour en connaître les conditions.

## Avertissement relatif à l'usage de l'IA

L’auteur a utilisé des outils d’intelligence artificielle générative comme aide au développement, notamment pour certaines tâches complexes ou répétitives. Il a examiné et vérifié les contenus générés avant leur intégration au projet et demeure responsable du code et des choix de conception.
