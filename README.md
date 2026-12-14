# Ciné-club : synchronisation TMDB et alertes de sortie

## 1. Lancer le projet

## 2. Ma démarche, étape par étape

### Étape 0 : Forker le projet

J'ai forké le dépôt du prof sur GitHub puis cloné mon fork. Le dépôt local a deux remotes : `origin` pour mon fork, où je pousse mon travail, et `upstream` pour le dépôt d'origine, au cas où le prof publie des mises à jour.

J'ai copié `.env.example` en `.env` et mis mon jeton TMDB dedans. Ce fichier n'est pas commité parce qu'il est dans le `.gitignore` : il contient un secret. Ensuite, `npm install`, `node ace migration:run` pour créer les tables, et `node ace db:seed` pour importer les films populaires de TMDB et les utilisateurs de test.

Fichiers créés :

- `.env` (uniquement en local) : les clés TMDB, lues et validées au démarrage par `start/env.ts` ;
- `AGENTS.md` : les instructions que l'agent IA lit à chaque session.

Ce que l'IA a proposé : une première version de `AGENTS.md` rédigée à partir du projet. J'ai gardé la structure (stack, organisation, commandes, contraintes, conventions, interdits) et corrigé la règle sur la langue des commentaires (voir _Mon agent IA_).

Vérification : `npm run dev` affiche le catalogue sur <http://localhost:3333>. En base, il y a 99 films et 2 utilisateurs après le seeder. Sur GitHub, mon fork affiche « forked from batosai/mmi3-td ».

### Étape 1 : Installer la file

### Étape 2 : Mettre à jour un film depuis TMDB

### Étape 3 : Les jobs de synchronisation

### Étape 4 : Planifier la synchronisation

### Étape 5 : La commande `movies:sync`

### Étape 6 : Importer les prochaines sorties

### Étape 7 : La section « Prochainement au cinéma »

### Étape 8 : Suivre un film à venir

### Étape 9 : Envoyer les alertes le jour de la sortie

### Étape 10 : La commande `notify:movie-releases`

## 3. Mon agent IA

### AGENTS.md

`AGENTS.md` donne à l'agent le contexte du projet sans que j'aie à le répéter à chaque conversation : la stack, où ranger les fichiers, les commandes, les contraintes du TP (tout passe par `@adonisjs/queue`, ni `cron` ni `setInterval`) et les interdits (ne jamais lire ni commiter `.env`, ne pas modifier une migration déjà jouée). Je n'y mets que ce que l'agent ne peut pas deviner en lisant le code.

Règles ajoutées en cours de route :

- **Commentaires, logs et commits en anglais** (commit `ae0162b`). La première version demandait des commentaires en français, alors que les messages de commit étaient déjà en anglais (Conventional Commits), comme le code. Le projet mélangeait donc deux langues. J'ai unifié : tout ce qui est technique est en anglais, et seul le texte affiché aux utilisateurs reste en français.

### Skills

## 4. Réponses aux questions « À savoir expliquer »

### Étape 1

### Étape 3

### Étape 9

## 5. Schéma : parcours d'une alerte de sortie

## 6. Ce qui m'a posé problème

## 7. Ce que je n'ai pas compris ou pas terminé
