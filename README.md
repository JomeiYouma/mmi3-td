# Ciné-club : synchronisation TMDB et alertes de sortie

## 1. Lancer le projet


```bash
npm install
cp .env.example .env   # puis renseigner les clés TMDB dans .env
node ace migration:run
node ace db:seed

npm run dev      # serveur HTTP sur http://localhost:3333
npm run worker   # worker de la file, écoute les files default et tmdb
```

## 2. Démarche

### Étape 0 : Forker le projet

Ai forké le dépôt sur GitHub puis cloné mon fork. Le dépôt local a deux remotes : `origin` pour mon fork, où je pousse le diff, et `upstream` pour le dépôt d'origine, au cas où des mises à jour sont publiées.

Ai copié `.env.example` en `.env` et mis mon jeton TMDB dedans. Ce fichier n'est pas commité parce qu'il est dans le `.gitignore` : il contient un secret. Ensuite, `npm install`, `node ace migration:run` pour créer les tables, et `node ace db:seed` pour importer les films populaires de TMDB et les utilisateurs de test.

Fichiers créés :

- `.env`
- `AGENTS.md`


### Étape 1 : Installer la queue

Quoi : la synchronisation du catalogue demande une centaine d'appels à TMDB, trop lourd et pas assez résistant pour HTTP. On installe donc une queue : les jobs sont enregistrées en base et un worker les exécute. Avec le driver `database`, les jobs sont stockés dans le SQLite du projet, dans la table `queue_jobs`.

Comment : `node ace configure @adonisjs/queue` avec le driver `database`, puis `node ace migration:run`. 

Fichiers updated :

- `config/queue.ts` : la config de la file (driver, file `tmdb` déclarée, 5 jobs en parallèle maximum, jobs cherchés dans `app/jobs/`) ;
- `start/scheduler.ts` : vide pour l'instant, c'est là que j'écrirai les planifications ;
- la migration `create_queue_tables` : crée `queue_jobs` (les jobs en attente) et `queue_schedules` (les planifications) ;
- `adonisrc.ts` : enregistre le provider de la file, les commandes `queue:*`, et charge `start/scheduler.ts` au démarrage du serveur web ;
- `start/env.ts` et `.env.example` : la variable `QUEUE_DRIVER`, vérifiée au démarrage ;
- `config/database.ts` : le mode WAL de SQLite, et l'exclusion des tables de la file de `database/schema.ts` ;
- `package.json` : le paquet, l'alias `#jobs/*` et le script `npm run worker`.

Les tables de la file sont gérées par le paquet, pas par des modèles Lucid : elles n'ont rien à faire dans `database/schema.ts`, qui sert de base aux modèles. Elles en sont exclues avec l'option `schemaGeneration.excludeTables`.

Ce que l'IA a proposé :

- passer `@adonisjs/core` de 7.5 à 7.7, parce que `@adonisjs/queue` demande au moins la 7.6. Gardé, sinon l'installation ne passait pas ;
- par défaut, le worker n'écoute que la file `default`. Un job rangé dans `tmdb` ne serait jamais traité. Le script `npm run worker` lance donc `queue:work --all-queues`, qui écoute `default` et toutes les files déclarées dans `config/queue.ts` ;
- activer le mode WAL de SQLite : le serveur, le worker et les commandes écrivent dans le même fichier, et sans WAL on risque des erreurs `database is locked` ;
- en plus, sans que ce soit demandé, un `busy_timeout` de 5 secondes : si la base est occupée, l'écriture attend au lieu d'échouer tout de suite. Gardé, parce qu'on a trois process sur le même fichier.

Vérification :

- après `node ace migration:run`, `sqlite3 tmp/db.sqlite3 .tables` affiche `queue_jobs` et `queue_schedules`, et `database/schema.ts` ne les contient pas ;
- `sqlite3 tmp/db.sqlite3 'PRAGMA journal_mode;'` répond `wal` ;
- `npm run worker` affiche `Starting worker for queues: default, tmdb` sans erreur (avec un avertissement « No jobs found », normal tant qu'aucun job n'existe) ;
- `npm run dev` affiche toujours le catalogue.

### Étape 2 : Update un film depuis TMDB

### Étape 3 : Les jobs de synchro

### Étape 4 : Planifier la synchronisation

### Étape 5 : La commande `movies:sync`

### Étape 6 : Importer les prochaines sorties

### Étape 7 : La section « Prochainement au cinéma »

### Étape 8 : Suivre un film à venir

### Étape 9 : Envoyer les alertes le jour de la sortie

### Étape 10 : La commande `notify:movie-releases`

## 3. Agent IA

### AGENTS.md

`AGENTS.md` donne à l'agent le contexte du projet sans que j'aie à le répéter à chaque conversation : la stack, où ranger les fichiers, les commandes, les contraintes du TP (tout passe par `@adonisjs/queue`, ni `cron` ni `setInterval`) et les interdits (ne jamais lire ni commiter `.env`, ne pas modifier une migration déjà jouée).

Règles ajoutées en cours de route :

- **Commentaires, logs et commits en anglais** (commit `ae0162b`). La première version demandait des commentaires en français, alors que les messages de commit étaient déjà en anglais (Conventional Commits), comme le code. Le projet mélangeait donc deux langues. J'ai unifié : tout ce qui est technique est en anglais, et seul le texte affiché aux utilisateurs reste en français.

### Skills

## 4. Réponses aux questions « À savoir expliquer »

### Étape 1

**Quels process tournent quand l'application fonctionne ? Qui enregistre une planification, qui l'exécute ?**

Il y a deux process en continu : le serveur HTTP (`npm run dev`) et le worker (`npm run worker`). Les commandes `ace` (comme `movies:sync`) sont un troisième type de process, qui start une tâche puis la stop.

Le serveur HTTP répond aux pages et peut mettre des jobs en queue. Au démarrage, il charge `start/scheduler.ts` (déclaré dans `adonisrc.ts` pour l'environnement `web`) : enregistrement des planifications dans la table `queue_schedules`.

Le worker lit les tables de la queue en boucle. Il exécute les jobs en attente et, quand une planification arrive à son terme, c'est lui qui l'exécute en lançant le job correspondant.

**Pourquoi utiliser une file plutôt qu'une boucle dans une commande lancée par un `cron` système ?**

Avec un `cron` qui lance une commande qui boucle sur tous les films, si le script plante au milieu, les films suivants ne sont jamais traités. Si il y a une erreur on a aucun retry. Et le `cron` se configure sur le serveur, en dehors du code : il n'est pas versionné, il faut le refaire à chaque install.

Avec la file, chaque tâche est un job enregistré en base qui survit à un redémarrage, il est retenté tout seul s'il échoue et la planification est écrite dans le code, donc versionnée avec lui.

### Étape 3

### Étape 9

## 5. Schéma : parcours d'une alerte de sortie

## 6. Ce qui m'a posé problème

## 7. Ce que je n'ai pas compris ou pas terminé
