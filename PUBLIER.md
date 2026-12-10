# Publier gladys-linky sur GitHub et dans le store Gladys

Compter 15 minutes. Il faut un compte GitHub et `git` sur ton PC.

## 1. Créer le dépôt

Sur <https://github.com/new> :

- **Repository name** : `gladys-linky`
- **Public** (obligatoire pour le store)
- Ne coche rien d'autre (pas de README, pas de licence) : tout est déjà dans ce dossier.

## 2. Mettre ton identifiant GitHub dans le manifest

Dans ce dossier :

```sh
./configurer-github.sh makefunbetter
```

## 3. Envoyer le code

```sh
git init -b main
git add -A
git commit -m "Intégration Linky (Conso API) pour Gladys"
git remote add origin https://github.com/makefunbetter/gladys-linky.git
git push -u origin main
```

GitHub demande un identifiant et un **jeton** (pas ton mot de passe) : crée-le sur
<https://github.com/settings/tokens> (« Generate new token (classic) », coche `repo`
et `workflow`).

## 4. Permissions des workflows

Rien à changer : laisse **Settings → Actions → General → Workflow permissions**
sur « Read repository contents ». Chaque workflow demande lui-même, dans son
fichier, les seuls droits dont il a besoin (`packages: write` pour publier
l'image, `contents: write` pour la Release).

## 5. Publier la version 1.0.0

```sh
git tag v1.0.0
git push --tags
```

Onglet **Actions** du dépôt : le workflow construit l'image Docker
(Raspberry Pi et PC) et la pousse sur `ghcr.io/makefunbetter/gladys-linky:1.0.0`.
Attends qu'il soit vert (5 à 10 minutes).

## 6. Rendre l'image publique

Sur ton profil GitHub → onglet **Packages** → `gladys-linky` → **Package settings**
→ en bas, **Change visibility** → **Public**. Sans ça, Gladys ne peut pas télécharger l'image.

## 7. Entrer dans le store

Sur la page du dépôt, roue dentée à côté de **About** → **Topics** → ajoute
`gladys-assistant-integration` → Save.

Dans l'heure, l'intégration apparaît dans **Intégrations → Installer une intégration**
de toutes les instances Gladys (en France). Si elle n'apparaît pas, la raison est
dans <https://integration-store-storage.gladysassistant.com/rejected.json>.

## Versions suivantes

Note les changements sous `## [Unreleased]` dans `CHANGELOG.md`, pousse, puis
**Actions → Release → Run workflow** (`patch`, `minor` ou `major`) : version,
image et release sont faites automatiquement.

## Et ton Gladys ?

Ta version « développeur » actuelle peut rester telle quelle. Si tu passes à la
version du store, désinstalle d'abord la version développeur : il faudra ensuite
recoller le jeton, ré-ajouter le Linky depuis Découverte et le rattacher à ton
contrat Tempo (l'historique est réimporté automatiquement).
