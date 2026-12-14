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

Ai copié `.env.example` en `.env` et mis mon jeton TMDB dedans. Ce fichier n'est pas commité parce qu'il est gitignoré : il contient un secret. Ensuite, `npm install`, `node ace migration:run` pour créer les tables, et `node ace db:seed` pour importer les films populaires de TMDB et les utilisateurs de test.

Fichiers créés :

- `.env`
- `AGENTS.md`

IA : aide pour `AGENTS.md`, règle sur la langue des commentaires corrigée après coup (voir Agent IA).

Vérif : `npm run dev` → catalogue affiché sur http://localhost:3333, 99 films en base après le seed. Le fork affiche « forked from batosai/mmi3-td ».


### Étape 1 : Installer la queue

Quoi : la synchronisation du catalogue demande une centaine d'appels à TMDB, trop lourd et pas assez résistant pour HTTP. On installe donc une queue : les jobs sont enregistrées en base et un worker les exécute. Avec le driver `database`, les jobs sont stockés dans le SQLite du projet, dans la table `queue_jobs`.

Comment : `node ace configure @adonisjs/queue` avec le driver `database`, puis `node ace migration:run`. 

Fichiers updated :

- `config/queue.ts` : config de la queue (driver, queue `tmdb`, 5 jobs en parallèle max) ;
- `start/scheduler.ts` : vide pour l'instant, pour les planifs ;
- migration `create_queue_tables` : tables `queue_jobs` et `queue_schedules` ;
- `adonisrc.ts` : provider, commandes `queue:*`, `start/scheduler.ts` chargé au start du serveur web ;
- `start/env.ts` et `.env.example` : variable `QUEUE_DRIVER` ;
- `config/database.ts` : mode WAL + tables de la queue exclues de `database/schema.ts` ;
- `package.json` : le package, l'alias `#jobs/*`, le script `npm run worker`.

Tables de la queue gérées par le package, pas par Lucid, donc rien à faire dans `schema.ts` → `schemaGeneration.excludeTables`.

IA :

- update `@adonisjs/core` 7.5 → 7.7, `@adonisjs/queue` demande la 7.6 min. Gardé.
- le worker n'écoute que `default` par défaut, donc `queue:work --all-queues` pour prendre `tmdb` aussi. Gardé.
- mode WAL : serveur, worker et commandes écrivent dans le même SQLite, sinon `database is locked`. Gardé.
- `busy_timeout` de 5 s, pas demandé : si la base est occupée, on attend au lieu de planter. Gardé, 3 process sur le même fichier.

Vérif :

- `node ace migration:run` puis `sqlite3 tmp/db.sqlite3 .tables` → `queue_jobs` et `queue_schedules`, absentes de `schema.ts` ;
- `PRAGMA journal_mode;` → `wal` ;
- `npm run worker` → `Starting worker for queues: default, tmdb`, pas d'erreur (juste « No jobs found », normal, aucun job pour l'instant) ;
- `npm run dev` → catalogue toujours OK.

### Étape 2 : Update un film depuis TMDB

Quoi : les films en base ne sont importés qu'une fois par le seeder, ensuite les notes, votes, dates changent chez TMDB. Il faut un service qui prend un film de la base, récupère sa fiche TMDB (`GET movie/{id}`) et update la base, seulement si quelque chose a changé.

Comment : on passe par le dirty checking de Lucid. `movie.merge(...)` avec les valeurs TMDB, puis `$isDirty` dit si quelque chose a changé, `$dirty` donne les nouvelles valeurs et `$original` les anciennes. Pas de changement → pas de `save()`, on renvoie `[]`.

Fichiers :

- `app/services/tmdb_movie_mapper.ts` : `toMovieAttributes()`, la seule conversion film TMDB → attributs du modèle (snake_case → camelCase, date texte → `DateTime`, overview ou date vide → `null`) ;
- `app/services/movie_sync_service.ts` : `sync(movie)`, update le film et renvoie la liste `{ column, before, after }` ;
- `app/services/tmdb_service.ts` : ajout de `movie(tmdbId)` pour l'endpoint Movie details, langue `fr-FR` en constante partagée ;
- `app/exceptions/tmdb_movie_not_found_exception.ts` : erreur dédiée quand TMDB répond 404 ;
- `database/seeders/movie_seeder.ts` : utilise `toMovieAttributes()` au lieu de sa propre conversion ;
- `tests/unit/tmdb_movie_mapper.spec.ts` : tests de la conversion, sans réseau.

IA :

- sortir la conversion du seeder dans un fichier à part, pour que seeder et synchro utilisent la même. Gardé, c'est demandé par le sujet.
- même langue `fr-FR` partout : sinon titres et synopsis changent de langue à chaque synchro et sont toujours vus comme modifiés. Gardé.
- une erreur dédiée pour le 404, les autres erreurs (réseau, 5xx, 429) remontent telles quelles. Gardé, ça prépare l'étape 3 : 404 → pas de retry, le reste → retry.
- dates renvoyées en texte (`2026-10-19`) dans la liste des changements, pour pouvoir les afficher direct. Gardé.

Vérif :

- titre d'un film modifié à la main (`update movies set title='Titre bidon' where id=10`), synchro → `[{"column":"title","before":"Titre bidon","after":"Dune : Troisième partie"}]`, titre restauré ;
- synchro relancée direct → `[]`, rien d'écrit ;
- synchro de tout le catalogue deux fois de suite : 47 films changés la première fois (votes et notes bougés depuis le seed), 0 la deuxième ;
- id inexistant (`999999999`) → `TmdbMovieNotFoundException` ;
- `npm test` → 2 tests OK.

### Étape 3 : Les jobs de synchro

### Étape 4 : Planifier la synchronisation

### Étape 5 : La commande `movies:sync`

### Étape 6 : Importer les prochaines sorties

### Étape 7 : La section « Prochainement au cinéma »

### Étape 8 : Suivre un film à venir

### Étape 9 : Envoyer les alertes le jour de la sortie

### Étape 10 : La commande `notify:movie-releases`

## 3. Agent IA

### Usage de l'IA

README écrit par moi, reformulé avec ChatGPT.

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
