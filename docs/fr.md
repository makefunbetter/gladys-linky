# Linky (Conso API)

Cette intégration récupère la consommation électrique de votre compteur
**Linky** chez Enedis et l'envoie dans le suivi d'énergie de Gladys. Avec un
contrat comme EDF Tempo, vous voyez ce que chaque jour vous a coûté selon sa
couleur.

## Présentation

Enedis n'ouvre son API (Data Connect) qu'aux entreprises agréées : un
particulier ne peut pas l'appeler directement. L'intégration passe donc par
[Conso API](https://conso.boris.sh), un service gratuit et open source qui
dispose de cet agrément et vous remet un jeton personnel pour lire votre
propre compteur. Conso API ne stocke pas vos données.

Ce que vous obtenez :

- un appareil **Linky** par compteur (point de livraison, PDL ou PRM) ;
- sa **consommation quotidienne**, ou sa **consommation par demi-heure** si
  vous choisissez la courbe de charge ;
- jusqu'à **3 ans d'historique**, récupérés petit à petit ;
- le **coût** calculé par Gladys à partir de votre contrat d'énergie.

Les données arrivent avec un jour de décalage : Enedis publie la
consommation de la veille vers 8 h. L'intégration lit votre compteur une
fois par jour, à 8 h et quelques minutes, et réessaie une seule fois
l'après-midi si la veille n'est pas encore disponible.

Conso API est un service gratuit tenu par une seule personne : il bloque
pendant des mois, sans prévenir, l'adresse IP des installations qui
l'appellent trop souvent ([ses règles](https://conso.boris.sh/blocage-ip)).
L'intégration ne fait donc **jamais plus de 3 requêtes par jour et par
compteur**, boutons « Tester » et « Synchroniser » compris. Ce compteur
survit aux redémarrages et aux réimports.

## Prérequis

- Un compteur Linky et un compte sur l'espace client Enedis
  (mon-compte-particulier.enedis.fr).
- Pour la demi-heure : activez la **collecte de la courbe de charge** dans
  votre espace client Enedis (rubrique « Gérer l'accès à mes données »). Les
  données horaires ne sont disponibles qu'à partir de cette activation.
- Gladys Assistant 5.3.0 ou plus récent.

## Configuration

1. Allez sur [conso.boris.sh](https://conso.boris.sh), cliquez sur le bouton
   de consentement, connectez-vous à votre espace Enedis et acceptez le
   partage de vos données. Copiez le **jeton** affiché à la fin.
2. Dans Gladys, ouvrez l'onglet **Configuration** de l'intégration et collez
   le jeton.
3. Facultatif : indiquez le **numéro de PDL** (14 chiffres, sur votre
   facture) si votre jeton couvre plusieurs compteurs et que vous n'en
   voulez qu'un.
4. Choisissez les **relevés** : quotidiens, ou toutes les 30 minutes (utile
   pour un contrat heures pleines / heures creuses ou Tempo).
5. Choisissez l'**historique à importer** (365 jours par défaut).
6. Cliquez sur **Tester la connexion** : la consommation du dernier jour
   connu s'affiche sous le bouton.
7. Ouvrez l'onglet **Découverte** et ajoutez l'appareil **Linky**.
8. Dans les **paramètres d'énergie** de Gladys, définissez ce Linky comme
   **compteur principal** et rattachez-lui votre contrat pour obtenir les
   coûts.

La première synchronisation démarre dans la minute qui suit l'ajout de
l'appareil, si l'on est après 8 h ; sinon cliquez sur **Synchroniser
maintenant**. Les 7 derniers jours (en demi-heure) ou la dernière année (en
quotidien) arrivent tout de suite. L'historique plus ancien arrive ensuite
à raison d'un bloc par jour : 7 jours de demi-heures, ou 1 an de relevés
quotidiens. Un an de demi-heures met donc environ 7 semaines à se remplir.
Pour un long historique tout de suite, préférez le quotidien.

Si vous passez de quotidien à demi-heure (ou l'inverse), mettez à jour
l'appareil dans l'onglet **Appareils** : l'historique de l'autre
granularité est conservé, la nouvelle est récupérée petit à petit.

## Actions

- **Tester la connexion** : vérifie le jeton et affiche la dernière
  consommation connue.
- **Synchroniser maintenant** : lit tout de suite vos compteurs. Ne fait rien
  si la synchronisation du jour a déjà réussi.
- **Réimporter l'historique** : oublie ce qui a été synchronisé et
  récupère à nouveau l'historique, petit à petit.

Chaque clic sur « Tester » ou « Synchroniser » consomme une des 3 requêtes
du jour.

## Dépannage

- **« Conso API a refusé le jeton »** : votre consentement a expiré ou a été
  révoqué. Refaites le consentement sur conso.boris.sh et collez le nouveau
  jeton. L'intégration n'appelle plus Conso API d'ici là.
- **« Conso API a bloqué l'adresse IP »** : trop de requêtes sont parties de
  votre connexion (cette intégration ou un autre outil Linky). Un nouveau
  jeton n'y change rien et le blocage peut durer longtemps. L'intégration
  s'arrête d'elle-même ; n'enregistrez à nouveau la configuration qu'après
  plusieurs jours.
- **« Limite quotidienne atteinte »** : les 3 requêtes du jour sont
  utilisées, la synchronisation reprend le lendemain.
- **« Enedis a refusé la requête »** en demi-heure : la collecte de la
  courbe de charge n'est pas activée, ou vient de l'être.
- **« Gladys a refusé les relevés »** : l'appareil n'est pas ajouté, ou il
  faut le mettre à jour dans l'onglet Appareils après un changement de
  relevés.
- **Pas de données d'hier à 9 h** : Enedis publie parfois plus tard ;
  l'intégration réessaie une fois l'après-midi, sinon le lendemain.
- Les logs de l'intégration sont disponibles depuis l'interface Gladys
  (`LOG_LEVEL=debug` pour le détail). Le jeton n'y apparaît jamais.
