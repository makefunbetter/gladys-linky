# gladys-linky

Intégration externe [Gladys Assistant](https://gladysassistant.com) qui
récupère la consommation électrique d'un compteur **Linky** (Enedis) à partir
de son numéro de PDL, via la passerelle gratuite
[Conso API](https://conso.boris.sh).

## Pourquoi ce projet

Tout est parti d'un contrat **EDF Tempo**. Avec Tempo, le prix du kWh change
selon la couleur du jour : bleu, blanc ou rouge. Un jour rouge en heures
pleines, le kWh coûte plusieurs fois plus cher qu'un jour bleu. Pour garder la
main sur sa facture, il faut donc voir sa consommation jour par jour, et même
demi-heure par demi-heure, en face du bon tarif.

Cette intégration fait remonter les relevés de votre Linky dans le suivi
d'énergie de Gladys. Gladys y applique votre contrat Tempo : vous voyez ce que
vous avez consommé, à quelle heure, et combien ça vous a coûté selon la couleur
du jour. De quoi repérer ce qui tourne pendant les jours rouges, et décaler ce
qui peut l'être.

- Un appareil « Linky » par compteur (PDL / PRM) du jeton.
- Consommation **quotidienne**, ou **par demi-heure** (courbe de charge), versée
  dans le suivi d'énergie de Gladys, qui calcule les coûts selon votre contrat.
- Une lecture par jour à 8 h et quelques minutes, une seule relance l'après-midi
  si Enedis n'a pas encore publié la veille. Jamais plus de 3 requêtes par jour
  et par compteur, boutons compris, pour respecter les
  [règles de Conso API](https://conso.boris.sh/blocage-ip).
- Historique (jusqu'à 3 ans) récupéré petit à petit : les jours récents tout de
  suite, puis un bloc plus ancien par jour.
- Boutons « Tester la connexion », « Synchroniser maintenant », « Réimporter
  l'historique ».

Documentation utilisateur : [docs/fr.md](docs/fr.md) · [docs/en.md](docs/en.md).

## Pourquoi Conso API

L'API Enedis Data Connect n'est ouverte qu'aux entreprises agréées : un
particulier ne peut pas l'appeler avec son seul PDL. Conso API détient
l'agrément, est gratuite et open source, et remet à chacun un jeton personnel
après consentement sur l'espace Enedis. Ses quotas sont partagés par tous ses
utilisateurs : l'intégration ne l'appelle qu'une fois par jour et par compteur
en temps normal, à une minute tirée au hasard après 8 h.

## Architecture

```
index.js            câblage du SDK (découverte, poll, actions, config)
src/consoApi.js     client Conso API + lecture du jeton (PRM, expiration)
src/readings.js     relevés Enedis -> kWh par jour ou par créneau de 30 min
src/time.js         heure de Paris, changements d'heure
src/sync.js         planification et synchronisation (curseurs, découpage)
src/stateStore.js   état persistant dans /data
src/devices.js      appareil Linky (une seule feature de consommation)
src/actions.js      boutons de l'écran Configuration
src/messages.js     messages fr/en
```

La consommation est publiée avec `publishEnergyConsumption` sur une feature
`energy-sensor` / `daily-consumption` ou `thirty-minutes-consumption` : les
relevés arrivent le lendemain, un index « en direct » écraserait une journée
entière dans une demi-heure. Gladys dérive la feature de coût et la valorise.

## Développement

```bash
npm install
npm test               # node --test, aucun appel réseau
npm run lint
npm run format:check
```

Lancer en local contre un Gladys (≥ 5.3.0) :

```bash
GLADYS_HOST_API_URL="http://localhost:1443" \
GLADYS_INTEGRATION_TOKEN="<jeton d'intégration>" \
GLADYS_INTEGRATION_SELECTOR="gladys-linky" \
DATA_DIR=./data LOG_LEVEL=debug \
npm start
```

## Publier sur le store Gladys

1. Créez un dépôt GitHub **public** `gladys-linky` et poussez ce dossier.
2. Remplacez `makefunbetter` par votre identifiant GitHub dans
   `gladys-assistant-integration.json` (`docker_image` et `cover_image`).
3. Activez GitHub Actions, puis poussez le tag `v1.0.0`
   (`git tag v1.0.0 && git push --tags`) : le workflow construit l'image
   multi-architecture sur `ghcr.io` et crée la release. Rendez le paquet
   `ghcr.io/<vous>/gladys-linky` **public** dans les réglages du paquet.
4. Ajoutez le topic `gladys-assistant-integration` au dépôt : l'indexeur
   horaire l'ajoute au catalogue de toutes les instances Gladys.
5. Versions suivantes : notez les changements sous `## [Unreleased]` dans
   `CHANGELOG.md`, puis **Actions → Release → Run workflow**.

Pour l'essayer avant de publier, Gladys permet aussi l'installation « dev »
d'une intégration à partir du nom de son image Docker.

## Qui est derrière

Un projet personnel, né de l'envie de dompter un contrat Tempo, et développé
de bout en bout avec [Claude](https://claude.ai), l'assistant d'Anthropic : du
code aux tests en passant par cette documentation. Les retours, idées et
corrections sont les bienvenus dans les issues.

Un grand merci à Boris K., qui fait vivre gratuitement
[Conso API](https://conso.boris.sh) ([bokub/conso-api](https://github.com/bokub/conso-api)) :
sans lui, ce projet n'existerait pas. Respectez ses règles d'utilisation, c'est
ce qui permet au service de rester ouvert à tous.

## Licence

Apache-2.0.
