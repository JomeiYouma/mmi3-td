# Ciné-club : synchronisation TMDB et alertes de sortie

## 1. Lancer le projet


```bash
npm install
cp .env.example .env   # puis renseigner les clés TMDB dans .env
node ace migration:run
node ace db:seed

npm run dev      # serveur HTTP sur http://localhost:3333
npm run worker   # worker de la queue, écoute les queues default, tmdb et mails
npx -y maildev   # faux serveur SMTP : port 1025, emails visibles sur http://localhost:1080 (téléchargé par npx au 1er lancement)
```

Synchro à la main :

```bash
node ace movies:sync 42           # film 42 tout de suite, tableau des changements
node ace movies:sync 42 --queue   # film 42 via la queue (worker)
node ace movies:sync --all        # tout le catalogue via la queue
node ace movies:upcoming          # import des prochaines sorties FR, affiche ajoutés / mis à jour
node ace movies:upcoming --queue  # pareil via la queue
node ace notify:movie-releases           # alertes de sortie du jour, via la queue
node ace notify:movie-releases --dry-run # liste film → email, n'envoie rien
node ace queue:scheduler:list     # voir les planifs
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

Quoi : deux jobs dans la queue `tmdb`. `SyncMovie` update un seul film, `SyncAllMovies` met en queue un `SyncMovie` par film du catalogue. Si TMDB plante sur un film, seul ce film est retenté, avec un délai qui augmente.

Comment : un job = une classe dans `app/jobs/` avec `execute()` et `failed()`. `SyncMovie.dispatch({ movieId })` écrit juste une ligne dans `queue_jobs`, c'est le worker qui l'exécute après. Dans le payload on met l'id local du film, pas le film entier : le job relit le film en base au moment où il tourne.

Fichiers :

- `app/jobs/sync_movie.ts` : `SyncMovie`, payload `{ movieId }`. Film supprimé de la base → on s'arrête sans erreur. 404 TMDB → warning dans les logs, pas de retry. Autre erreur → on la relance, la queue retry. `failed()` log l'échec définitif ;
- `app/jobs/sync_all_movies.ts` : `SyncAllMovies`, récupère juste les ids des films et fait un `SyncMovie.dispatchMany(...)`, un seul insert pour les 99 jobs. N'appelle jamais TMDB ;
- `app/services/tmdb_service.ts` : `retry: 0` sur le client `ky`.

`SyncAllMovies` a 2 retries : si le dispatch plante, on relance le fan-out.

Retry : 5 retries max, backoff exponentiel 10 s, 20 s, 40 s, 80 s, 160 s (± 25 % au hasard pour que les films ne retapent pas TMDB à la même seconde). Ça fait environ 5 min avant d'abandonner, ça suffit pour une synchro de nuit (planifiée à l'étape 4).

Le 404 : le job attrape `TmdbMovieNotFoundException` (étape 2), log un warning et se termine sans erreur, donc la queue ne retente pas.

IA :

- couper les retries de `ky` (2 par défaut) : sinon chaque tentative de la queue fait jusqu'à 3 appels à TMDB. Gardé, c'est la queue qui gère les retries.
- `dispatchMany` pour mettre les 99 jobs en un seul insert au lieu de 99 requêtes. Gardé.
- dans `failed()`, logger aussi l'erreur d'origine : après le dernier retry la queue l'emballe dans une erreur générique « max attempts reached ». Gardé.
- rien refusé sur cette étape.

Vérif (worker lancé en `LOG_LEVEL=debug`, jobs dispatchés via une commande ace temporaire en attendant `movies:sync` de l'étape 5) :

- titre modifié à la main, `SyncMovie` dispatché → log `movie 5 synced, 1 column(s) changed: title`, titre restauré ;
- `tmdb_id` mis à `999999999` → un seul warning `not found at TMDB`, pas de retry ;
- `movieId` qui n'existe pas → `no longer exists, sync skipped`, pas d'erreur ;
- TMDB rendu injoignable (`TMDB_BASE_URL=http://127.0.0.1:9` pour un 2e worker) → 6 tentatives avec des délais d'environ 10 s, 16 s, 40 s, 66 s, 123 s, puis `sync failed for good`. Pendant ce temps, un autre film passe normalement sur le worker normal ;
- base remise à l'état du seed, puis `SyncAllMovies` → `dispatched 99 SyncMovie`, 47 logs `synced`, 52 `already up to date`, 0 erreur, queue vide à la fin.

### Étape 4 : Planifier la synchronisation

Quoi : lancer `SyncAllMovies` chaque nuit à 3h heure de Paris, avec la planification de `@adonisjs/queue`, pas de `cron` système. Planif dans le code, versionnée avec le repo.

Comment : une ligne dans `start/scheduler.ts` :

```ts
await SyncAllMovies.schedule({}).id('sync-all-movies').cron('0 3 * * *').timezone('Europe/Paris').run()
```

- `start/scheduler.ts` est chargé seulement par le serveur HTTP (preload `web` dans `adonisrc.ts`). Au démarrage il enregistre la planif dans `queue_schedules` ;
- l'enregistrement est un upsert sur l'`id` : redémarrer le serveur update la même ligne, pas de doublon ;
- c'est le worker qui exécute : il regarde les planifs arrivées à échéance (`next_run_at`), dispatch le job et calcule la prochaine date ;
- `timezone('Europe/Paris')` obligatoire : par défaut c'est UTC, donc 3h UTC = 4h ou 5h à Paris. Avec le fuseau, 3h Paris = 2h UTC l'hiver, 1h UTC l'été.

Fichiers :

- `start/scheduler.ts` : la planif, avec un commentaire sur qui enregistre / qui exécute et le fuseau.

IA :

- `id` fixe (`sync-all-movies`) : sans id, la planif prend le nom du job, ça marche aussi, mais si on planifie 2 fois le même job ça se marcherait dessus. Gardé.
- pour tester sans attendre 3h : passer `next_run_at` dans le passé en base, plutôt que `trigger()` qui dispatch direct sans passer par `next_run_at`. Gardé, ça teste le vrai chemin du worker.
- rien refusé sur cette étape.

Vérif :

- serveur démarré 3 fois → toujours 1 seule ligne dans `queue_schedules` ;
- `node ace queue:scheduler:list` → `sync-all-movies | SyncAllMovies | 0 3 * * * | active | ... | 2026-12-15T02:00:00.000Z` (2h UTC = 3h Paris en hiver) ;
- serveur arrêté, worker seul, `next_run_at` mis dans le passé avec sqlite → log `dispatching scheduled job SyncAllMovies`, puis `dispatched 99 SyncMovie job(s)`, 0 erreur. Après, `run_count` = 1 et `next_run_at` revient au lendemain 3h Paris.

### Étape 5 : La commande `movies:sync`

Quoi : une commande ace pour relancer la synchro à la main : un film tout de suite, un film via la queue, ou tout le catalogue.

Comment : une classe dans `commands/` qui hérite de `BaseCommand`, chargée toute seule par ace. `@args.string` pour l'id du film (optionnel), `@flags.boolean` pour `--queue` et `--all`. `startApp: true` pour avoir la base et les modèles. La commande ne fait qu'appeler le service (étape 2) ou dispatch les jobs (étape 3).

| Commande | Effet |
| --- | --- |
| `node ace movies:sync 42` | synchro du film 42 direct, tableau Colonne / Avant / Après |
| `node ace movies:sync 42 --queue` | `SyncMovie` mis en queue, le worker le traite |
| `node ace movies:sync --all` | `SyncAllMovies` mis en queue, le worker fait le reste (pas 99 appels TMDB dans la commande, même chemin que le job planifié) |

Fichiers :

- `commands/movies_sync.ts` : la commande. Erreur → `this.logger.error(...)` + `this.exitCode = 1`. Film déjà à jour → message `déjà à jour` au lieu d'un tableau vide. Valeurs longues coupées à 60 caractères avec « … », `null` affiché « — ».

Cas d'erreur, exit 1 : pas d'id ni `--all`, id pas un entier, id + `--all`, film pas en base, film absent de TMDB (404), TMDB en panne (message qui conseille `--queue`). On met `exitCode = 1` plutôt que throw : message propre au lieu d'une stack trace.

IA :

- vérifier que le film existe aussi avec `--queue`, avant de dispatcher : sinon on met en queue un job pour un film qui n'existe pas. Gardé.
- `--all --queue` accepté avec un message : `--all` passe toujours par la queue de toute façon. Gardé.
- rien refusé sur cette étape.

Vérif :

- titre et `vote_count` du film 12 modifiés à la main → `node ace movies:sync 12` → tableau avec `title` et `vote_count`, avant / après, exit 0 ;
- relancé direct → `Film 12 « Maman, j'ai raté l'avion ! » déjà à jour.` ;
- `node ace movies:sync` sans rien → erreur, `echo $?` → 1. Pareil pour `999999` (pas en base), `abc`, `2 --all`, et un film avec un `tmdb_id` bidon (404) ;
- synopsis long → coupé avec « … » dans le tableau ;
- `TMDB_BASE_URL=http://127.0.0.1:9/3 node ace movies:sync 2` (TMDB injoignable) → `Échec de la mise à jour…`, exit 1, rien modifié ;
- `movies:sync 2 --queue` avec le worker lancé → la commande rend la main direct, le worker log `movie 2 synced` ;
- `movies:sync --all` → le worker log `dispatched 99 SyncMovie job(s)`, queue vide à la fin, 0 erreur.

### Étape 6 : Importer les prochaines sorties

Quoi : le seeder n'importe que les films populaires, presque aucun film à venir en base. On importe les prochaines sorties en salle en France (`GET movie/upcoming` avec `region=FR`), chaque nuit avant la synchro de 3h.

Comment : un service d'import, utilisé par le job, la commande et le seeder (même code partout).

- lit les pages une par une, max 5 (`MAX_UPCOMING_PAGES`, 100 films, la liste FR en fait ~50), stop avant si `total_pages` est atteint ;
- garde seulement les films qui sortent aujourd'hui ou plus tard. « Aujourd'hui » = date du jour à Paris (`todayInParis()`), pas celle du serveur ;
- dédoublonne par id TMDB (un film peut être sur 2 pages), puis `updateOrCreateMany('tmdbId', ...)` : film connu → update, sinon création. Pas de doublon possible ;
- toutes les pages sont lues avant d'écrire : si TMDB plante au milieu, la base n'est pas touchée.

Fichiers :

- `app/services/upcoming_import_service.ts` : l'import, renvoie `{ added, updated, skipped }` (`updated` = films déjà en base) ;
- `app/services/tmdb_service.ts` : `upcoming(page)`, région `FR` en constante, et `movie()` qui renvoie la date FR (`frenchReleaseDate()`) ;
- `app/jobs/import_upcoming_movies.ts` : `ImportUpcomingMovies`, queue `tmdb`, mêmes retries que `SyncMovie` ;
- `commands/movies_upcoming.ts` : `node ace movies:upcoming` (direct, affiche ajoutés / mis à jour), `--queue` pour passer par le worker ;
- `start/scheduler.ts` : planif `import-upcoming-movies` à 2h30 Paris, avant la synchro de 3h ;
- `database/seeders/movie_seeder.ts` : appelle aussi l'import après les populaires ;
- `tests/unit/upcoming_import_service.spec.ts` : tests du « aujourd'hui à Paris » (juste après minuit, hiver et été) et du filtre de date ;
- `tests/unit/french_release_date.spec.ts` : tests du choix de la date FR.

IA :

- planif à 2h30 : comme ça les films importés passent aussi dans la synchro de 3h. Gardé.
- **corrigé** : après l'import, la synchro remettait une autre date de sortie. `movie/upcoming?region=FR` donne la date de sortie en France, mais la fiche détaillée `movie/{id}` donne la date principale. Ex. un film importé au 6 janvier 2027 repassait au 10 décembre 2026 → considéré comme déjà sorti. Correction : `movie/{id}` demande aussi `release_dates`, on prend la date FR en salle (`frenchReleaseDate()`). Voir « Ce qui m'a posé problème ».
- rien refusé sur cette étape.

Vérif :

- avant : 99 films, 4 dans le futur ;
- `node ace movies:upcoming` → 43 ajoutés, 3 déjà en base mis à jour, 3 ignorés (date passée ou vide). Après : 142 films, 48 dans le futur (4 + 43 ajoutés + 1 déjà en base dont la date FR est dans le futur), aucun film ajouté avec une date passée ;
- relancé → 0 ajouté, 46 mis à jour, toujours 142 films. `select tmdb_id, count(*) from movies group by tmdb_id having count(*) > 1` → rien ;
- `--queue` → la commande rend la main direct, le worker log les compteurs ;
- serveur démarré → `queue:scheduler:list` montre `import-upcoming-movies` (prochain passage 01:30 UTC = 2h30 Paris) et `sync-all-movies` (02:00 UTC = 3h Paris) ;
- `node ace db:seed` relancé → toujours 142 films, pas de doublon ;
- après la correction : import puis synchro complète, 2 fois → 0 date changée au 2e tour.

### Étape 7 : La section « Prochainement au cinéma »

Quoi : une section sur l'accueil avec 6 films à venir, du plus proche au plus lointain, avec « Sortie le 9 décembre 2026 » à la place de l'année et de la note. Pas de « Tout voir ». La bannière « À l'affiche » ne doit jamais montrer un film pas encore sorti.

Comment : la règle « sorti / pas encore sorti » est écrite à un seul endroit, dans le modèle `Movie` : un film est à venir si `release_date > aujourd'hui à Paris` (un film qui sort aujourd'hui est sorti). Elle sert pour les requêtes (scopes `upcoming` et `released`). Le getter `isUpcoming` n'est pas encore utilisé, prévu pour l'étape 8. Tri par date puis par `id`, pour un ordre stable. Pas de « Tout voir » : le catalogue n'est pas trié par date de sortie.

Fichiers :

- `app/models/movie.ts` : la règle, scopes `upcoming()` / `released()`, getter `isUpcoming` ;
- `app/utils/dates.ts` : `todayInParis()`, la date du jour à Paris, pas celle du serveur ;
- `app/controllers/home_controller.ts` : nouvelle requête `upcoming` (scope `upcoming`, tri par date croissante, 6 films). `featured` (bannière) et « Dernières sorties » passent par le scope `released` au lieu de `DateTime.now()` du serveur ;
- `app/transformers/movie_transformer.ts` : `releaseDateText` (« 9 décembre 2026 », « 1er janvier 2027 ») formaté côté serveur ;
- `inertia/components/movie_rail.tsx` : props `showAllLink` (cacher « Tout voir ») et `cardDisplay` ;
- `inertia/components/movie_card.tsx` : mode `release` qui affiche « Sortie le … » au lieu de année · note ;
- `inertia/pages/home.tsx` : la nouvelle section, avec `showAllLink={false}` et `cardDisplay="release"`. Si la liste est vide, `MovieRail` ne rend rien ;
- `tests/unit/release_date_display.spec.ts` : tests de la règle et du format de date.

IA :

- date formatée côté serveur avec Luxon, pas dans le navigateur : `new Date('2026-12-09')` = minuit UTC → 8 décembre affiché à l'ouest de UTC. Gardé.
- la bannière ne prenait aucun filtre de date avant. Corrigé avec le scope `released`.
- « Dernières sorties » utilisait la date du serveur au lieu de Paris. Corrigé avec le même scope.
- rien refusé sur cette étape.

Vérif :

- `select id, title, release_date from movies where release_date > date('now','localtime') order by release_date, id limit 6` → mêmes 6 films, même ordre que sur la page ;
- capture de la page (Playwright, 1280 px) : « Sortie le 15 décembre 2026 », « Sortie le 16 décembre 2026 », pas de « Tout voir » sur la section, les autres sections inchangées (année · note, « Tout voir ») ;
- bannière : film sorti le 11/12/2026. Testé aussi avec une fausse date du jour : elle saute les films pas encore sortis ;
- toutes les dates futures reculées de 10 ans (base sauvegardée avant, remise après) → la section disparaît de la page ;
- navigateur forcé sur le fuseau de Los Angeles → toujours les bonnes dates ;
- `npm test` → tests de `release_date_display` OK.

### Étape 8 : Suivre un film à venir

Quoi : un utilisateur connecté peut suivre un film pas encore sorti, pour être averti à la sortie. Il reçoit un email de confirmation, sans que la requête HTTP attende l'envoi.

Comment :

- `@adonisjs/mail` installé avec `node ace configure @adonisjs/mail --transports=smtp`, SMTP vers MailDev en local (`localhost:1025`) ;
- table `movie_follows` : `user_id`, `movie_id`, `alert_sent_at` (null tant que l'alerte de sortie n'est pas partie, sert à l'étape 9). Index UNIQUE sur `(user_id, movie_id)` : c'est la base qui empêche de suivre 2 fois. Clés étrangères en `ON DELETE CASCADE` : user ou film supprimé → ses suivis partent avec ;
- 2 routes dans `middleware.auth()` : `POST /movies/:id/follow` et `DELETE /movies/:id/follow` ;
- la règle « pas encore sorti » est celle du modèle `Movie` (étape 7) : `isUpcoming` sert au service (refus) et à la page (bouton) ;
- l'email : le contrôleur crée le suivi puis dispatch `SendFollowConfirmation({ followId })` dans la queue `mails`. La requête ne parle jamais au SMTP, elle répond direct.

Fichiers :

- `database/migrations/..._create_movie_follows_table.ts` : la table, l'index unique, les FK cascade ;
- `app/models/movie_follow.ts` + relations dans `movie.ts` et `user.ts` ;
- `app/services/movie_follow_service.ts` : `follow()` (refuse si déjà sorti, ne crée pas de doublon, course entre 2 requêtes : l'erreur UNIQUE est attrapée), `unfollow()`, `isFollowing()` ;
- `app/controllers/movie_follows_controller.ts` : les 2 routes, message flash en français, redirection vers la fiche ;
- `app/jobs/send_follow_confirmation.ts` : le job d'email, queue `mails`, 5 retries en backoff exponentiel. Relit le suivi : s'il a été supprimé entre-temps, pas d'email ;
- `app/mails/movie_follow_confirmation.ts` + `resources/views/emails/movie_follow_confirmation_html.edge` : l'email (titre, date de sortie, lien vers le film) ;
- `inertia/pages/movies/show.tsx` : le bouton « M'avertir à la sortie » / « Ne plus suivre », seulement si le film est à venir. Déconnecté → « Connectez-vous pour être averti » ;
- `config/mail.ts`, `config/queue.ts` (queue `mails`), `config/database.ts` (`foreign_keys = ON`), `start/routes.ts`, `start/env.ts`, `.env.example` ;
- `app/utils/dates.ts` : `todayInParis()` sorti du service d'import, le modèle et le service s'importaient l'un l'autre ;
- `tests/functional/movie_follow.spec.ts` : 6 tests (FK actives, refus si sorti, suivi + 1 job, doublon refusé par la base, unfollow + cascade, job d'email).

IA :

- un job à nous plutôt que `mail.sendLater()` : `sendLater` = file en mémoire, perdue au redémarrage. Notre job est en base, retry si le SMTP tombe. Gardé.
- payload = juste `followId`, pas l'email ni le contenu : rien de perso dans `queue_jobs`, et le job relit le suivi. Gardé.
- `foreign_keys = ON` mis à la main : actif avec better-sqlite3, pas dans le CLI `sqlite3`. Gardé, pour ne pas dépendre du build.
- écarté : brancher la queue comme « messenger » de `mail` pour garder `sendLater()`. Le job aurait stocké tout l'email (adresse, contenu) dans `queue_jobs`.

Vérif (MailDev, serveur et worker lancés, test dans Chrome avec Playwright) :

- déconnecté : pas de bouton, POST forcé → redirigé vers `/login`, pas de ligne ;
- connecté (peter) sur un film à venir : clic → réponse en 26 ms, bouton « Ne plus suivre », email reçu dans MailDev ~1 s après (« Vous suivez « Avengers : Doomsday » ») ;
- POST rejoué → toujours 1 ligne. Insert en double avec `sqlite3` → `UNIQUE constraint failed` ;
- film déjà sorti : pas de bouton, POST forcé → « … est déjà sorti », pas de ligne ;
- MailDev coupé : suivre un film → réponse en 61 ms, suivi créé, le job d'email retry. MailDev relancé → email reçu ;
- « Ne plus suivre » → ligne supprimée, bouton revenu ;
- user supprimé (dans une transaction annulée ensuite) → ses suivis disparaissent ;
- `npm test` → 25 tests OK.

### Étape 9 : Envoyer les alertes le jour de la sortie

Quoi : chaque matin à 8h heure de Paris, les abonnés d'un film qui sort aujourd'hui reçoivent un email. Jamais 2 fois la même alerte, et un email en échec définitif n'est pas marqué comme envoyé.

Comment :

- planif `send-release-alerts` à 8h Paris dans `start/scheduler.ts`, après la synchro de 3h (dates à jour) ;
- le job planifié `DispatchReleaseAlerts` n'envoie rien lui-même : il cherche les suivis à alerter et dispatch un `SendReleaseAlert({ followId })` par email, dans la queue `mails`. Un email qui plante est retenté seul ;
- les suivis à alerter : `alert_sent_at` null, film sorti (scope `released` de l'étape 7), et sorti il y a 7 jours max. Si un passage a été raté (worker arrêté), les alertes en retard partent au passage suivant, avec « Déjà en salle : … » comme sujet ;
- `alert_sent_at` est rempli seulement après l'envoi réussi. Échec définitif → reste null, retenté au prochain passage (tant que le film est sorti depuis 7 jours max).

Pas de double envoi, 4 protections :

- on ne prend que les suivis avec `alert_sent_at` null ;
- chaque job est dispatché avec `.dedup({ id: 'follow-<id>' })` : tant qu'un job pour ce suivi est en queue (en attente, en retry ou en cours), un 2e dispatch est ignoré. `dispatchMany` refuse la dédup, donc un `dispatch` par suivi ;
- le job d'envoi relit le suivi avant d'envoyer : déjà envoyé ou supprimé → il ne fait rien ;
- `alert_sent_at` écrit avant que la ligne du job disparaisse, donc la dédup ne se libère qu'une fois le suivi marqué.

Fichiers :

- `app/services/release_alert_service.ts` : la requête des alertes à envoyer, à un seul endroit (job + commande) ;
- `app/jobs/dispatch_release_alerts.ts` : le job planifié, 1 dispatch dédupliqué par suivi ;
- `app/jobs/send_release_alert.ts` : l'envoi d'un email, 8 retries en backoff exponentiel (30 s → 30 min, ~1h30 de panne couverte), marque `alert_sent_at` après l'envoi ;
- `app/mails/movie_release_alert.ts` + `resources/views/emails/movie_release_alert_html.edge` : l'email ;
- `start/scheduler.ts` : la planif à 8h ;
- `tests/functional/release_alert.spec.ts` : 5 tests (sélection et limite de 7 jours, 1 job dédupliqué par alerte, pas de 2e envoi, sujet en retard, échec SMTP → pas marqué).

IA :

- limite de 7 jours de retard : au-delà l'email ne sert plus à rien, et ça évite d'envoyer d'un coup un vieux stock d'alertes (base restaurée, date bougée par TMDB). Gardé.
- `removeOnFail: true` sur le job d'envoi : sinon la ligne en échec garde le dedup id et bloque ce suivi pour toujours. Gardé.
- `dispatchMany` (prévu sur mon schéma) remplacé par un `dispatch` par suivi, pour pouvoir utiliser la dédup. Corrigé.
- `markSent` log l'erreur au lieu de la lancer : sinon la queue retente et renvoie l'email. Gardé.

Vérif (MailDev + worker lancés) :

- peter et ben suivent « La bola negra », date de sortie mise à aujourd'hui avec sqlite ;
- `node ace notify:movie-releases --dry-run` → 2 lignes (film → email), rien envoyé ;
- `node ace notify:movie-releases` 2 fois de suite → MailDev : **2 emails** « Sortie aujourd'hui : La bola negra » (peter, ben), pas 4. `alert_sent_at` rempli pour les deux ;
- 3e fois → « Aucune alerte de sortie à envoyer » ;
- MailDev coupé, retries baissés le temps du test → `failed for good, not marked as sent`, `alert_sent_at` reste null. MailDev relancé, commande relancée → 1 email ;
- film sorti hier, alerte pas envoyée → pris par le passage suivant, sujet « Déjà en salle : … » ;
- serveur démarré → `queue:scheduler:list` montre `send-release-alerts`, prochain passage 07:00 UTC = 8h Paris. `next_run_at` mis dans le passé → le worker lance le job et envoie l'alerte.

### Étape 10 : La commande `notify:movie-releases`

Quoi : lancer l'envoi des alertes du jour à la main, ou juste voir ce qui partirait.

Comment :

| Commande | Effet |
| --- | --- |
| `node ace notify:movie-releases` | dispatch `DispatchReleaseAlerts`, le même job que la planif de 8h : mêmes retries, même protection contre les doublons |
| `node ace notify:movie-releases --dry-run` | tableau Film / Sortie / Email, rien envoyé ni mis en queue |

Rien à envoyer → « Aucune alerte de sortie à envoyer », dans les 2 modes. La commande utilise la même requête que le job (`release_alert_service.ts`).

Fichiers :

- `commands/notify_movie_releases.ts` : la commande.

IA :

- vérifier s'il y a des alertes avant de dispatcher, pour afficher « rien à envoyer » direct au lieu de mettre un job vide en queue. Gardé.
- rien refusé sur cette étape.

Vérif : voir étape 9 (2 lancements → 2 emails, 3e lancement → rien à envoyer, `--dry-run` → rien dans MailDev ni dans `queue_jobs`).

### Bonus : erreurs TypeScript du projet de départ

Quoi : `npm run typecheck` sortait 2 erreurs déjà là avant le TP.

- `app/controllers/reviews_controller.ts` : `store({ request })` est vide, `request` jamais utilisé. Remplacé par `store({}: HttpContext)`, comme `index` juste au-dessus. Ne change rien, la méthode était déjà vide ;
- `providers/api_provider.ts` : le serializer était typé avec `SimplePaginatorMetaKeys`, qui décrit les **noms** des clés de pagination (que des `string`), alors que la méthode renvoie les **valeurs** (`total` est un `number`). Remplacé par `LucidPaginatorMetaData` (`@adonisjs/core/types/transformers`), le type que renvoie déjà `isLucidPaginatorMetaData()`.

IA : pas de `@ts-ignore` ni de `as any`, on corrige le type. Gardé.

Vérif : `npm run typecheck` → 0 erreur, `npm test` → 30 tests OK. Pas testé à l'exécution : aucune route n'appelle `ctx.serialize` avec une pagination.

## 3. Agent IA

### Usage de l'IA

README écrit par moi, reformulé avec ChatGPT.

Échanges avec les sous-agents (prompts, commandes, rapports) dans [`docs/ia/`](docs/ia/README.md).

### AGENTS.md

`AGENTS.md` donne à l'agent le contexte du projet sans que j'aie à le répéter à chaque conversation : la stack, où ranger les fichiers, les commandes, les contraintes du TP (tout passe par `@adonisjs/queue`, ni `cron` ni `setInterval`) et les interdits (ne jamais lire ni commiter `.env`, ne pas modifier une migration déjà jouée).

Règles ajoutées en cours de route :

- **Commentaires, logs et commits en anglais** (commit `ae0162b`). La première version demandait des commentaires en français, alors que les messages de commit étaient déjà en anglais (Conventional Commits), comme le code. Le projet mélangeait donc deux langues. J'ai unifié : tout ce qui est technique est en anglais, et seul le texte affiché aux utilisateurs reste en français.
- **Méthode de travail** (commit `bf9275f`) : avant chaque étape l'agent explique les notions Adonis, le code passe par des sous-agents avec un prompt rédigé par l'agent principal, le README passe par moi. Sinon l'agent écrit tout d'un bloc et le README n'est plus le mien.
- **Planifs : `id` fixe + `timezone('Europe/Paris')`** (préventif, étape 4) : par défaut une planif est en UTC, donc 3h UTC = 4h ou 5h à Paris. Et sans `id` fixe, l'id par défaut est le nom du job : deux planifs du même job (ex. 3h et 15h) s'écrasent.
- **Pas de retry dans `ky`** (repéré en relisant le code à l'étape 2) : `ky` retentait déjà 2 fois tout seul, en plus des retries de la queue → jusqu'à 3 appels TMDB par tentative.
- **Emails par des jobs de la queue `mails`, pas `mail.sendLater()`** (étape 8) : `sendLater` garde l'email en mémoire par défaut, perdu si le serveur redémarre. Et `mail.send` dans la requête la ferait planter si le SMTP est en panne.
- **Jobs TMDB dans la queue `tmdb`** (préventif, étape 1) : par défaut le worker n'écoute que `default`, un job mis ailleurs sans déclarer la queue ne tourne jamais.

### Skills

Pas de skill créée. Chaque étape passait par un prompt de sous-agent écrit pour l'étape (objectif, fichiers, critères du sujet, vérifs), et `AGENTS.md` suffisait pour le contexte général. Chaque étape était différente, donc pas de skill.

Le seul candidat : **créer un job `@adonisjs/queue`**, fait 6 fois dans le TP (`SyncMovie`, `SyncAllMovies`, `ImportUpcomingMovies`, `SendFollowConfirmation`, `DispatchReleaseAlerts`, `SendReleaseAlert`), souvent avec les mêmes règles : queue nommée, retries en backoff exponentiel pour les jobs d'envoi ou d'appel TMDB, payload = juste un id, le job relit la base, `failed()` qui log la cause, logs en anglais.

Description possible : « Créer un job @adonisjs/queue dans app/jobs selon les conventions du projet (queue tmdb ou mails, retry exponentiel, payload id seul, failed() qui log error.cause). À utiliser dès qu'un traitement doit passer en arrière-plan. »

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

**Pourquoi un job par film plutôt qu'un seul job qui boucle sur tout le catalogue ?**

Avec un seul job qui boucle, si TMDB plante au film 50, tout le job échoue. Le retry repart du film 1 et rappelle TMDB pour 49 films déjà faits, et si ça replante, les films 51 à 99 ne sont jamais traités.

Avec un job par film, chaque film a ses propres tentatives : seul celui qui plante est retenté, les autres passent. Un job en attente de retry ne bloque pas le worker, donc les autres films continuent. Le worker en fait 5 en parallèle, et dans les logs on voit direct quel film a planté.

### Étape 9

**Pourquoi la contrainte « ne jamais ralentir la requête HTTP » est-elle respectée par construction pour l'alerte du jour J ?**

Parce qu'il n'y a aucune requête HTTP dans l'envoi de l'alerte. Le clic sur « M'avertir à la sortie » écrit juste une ligne dans `movie_follows` (et dispatch l'email de confirmation). L'alerte du jour J part de la planif de 8h : c'est le worker qui lance `DispatchReleaseAlerts`, puis un `SendReleaseAlert` par email. Tout se passe dans le process du worker, des jours après la requête. Même si le SMTP est lent ou en panne, aucun utilisateur n'attend.

## 5. Schéma : parcours d'une alerte de sortie

![Parcours d'une alerte de sortie](docs/parcours_alerte_sortie.png)

## 6. Ce qui m'a posé problème

**La date de sortie qui change toute seule (étape 6).** Après l'import des prochaines sorties, `node ace movies:sync` sur un film importé changeait sa `release_date` : 2027-01-06 → 2026-12-10, 2026-12-23 → 2026-11-06… 5 films sur 8 testés. Trouvé en lançant `movies:sync` sur les films importés, puis en comparant la réponse de `movie/upcoming` et celle de `movie/{id}` pour un même film.

Compris : deux endpoints TMDB, deux dates. `movie/upcoming?region=FR` donne la date de sortie en France, `movie/{id}` donne la date « principale » (souvent la première sortie dans le monde). Donc chaque nuit l'import de 2h30 met la date FR, la synchro de 3h remet la date principale. Un film à venir passait pour déjà sorti, donc plus dans « Prochainement » et pas d'alerte le bon jour (étapes 7 à 10).

Corrigé : `movie/{id}` est appelé avec `append_to_response=release_dates`, et `frenchReleaseDate()` prend la date de sortie en salle en France (type 3, sinon type 2 sortie limitée), sinon la date principale. Le reste du code (conversion, service de synchro) ne change pas. Vérif : import + synchro complète deux fois → 0 date changée au 2e tour. Des tests unitaires couvrent le choix de la date.

## 7. Ce que je n'ai pas compris ou pas terminé

- les vraies exécutions à 2h30, 3h et 8h pas observées : testées en mettant `next_run_at` dans le passé ;
- notes et votes : `movie/upcoming` et `movie/{id}` ne donnent pas toujours les mêmes valeurs, donc l'import de 2h30 et la synchro de 3h réécrivent `vote_average` / `vote_count` chaque nuit. Pas grave, mais ça fait des « changements » dans les logs ;
- le seeder importe les populaires avec la date principale, la date FR n'arrive qu'à la première synchro ;
- si le worker plante pile entre l'envoi SMTP et la mise à jour de `alert_sent_at`, l'email peut partir 2 fois, rare ;
- `failed()` de `SendFollowConfirmation` log une cause vide quand le SMTP est injoignable, corrigé seulement dans `SendReleaseAlert` (`describeCause`) ;
- au-delà de 7 jours de retard, une alerte n'est jamais envoyée, sans trace ;
- `DispatchReleaseAlerts` n'a que 2 retries : s'il échoue pour de bon, pas d'alerte avant le lendemain ;
- envoi testé seulement avec MailDev, pas de vrai SMTP ;
- `npm run lint` signale 2 erreurs de format dans `database/schema.ts` : fichier régénéré par Lucid à chaque migration, pas au format prettier, et on ne le touche pas à la main ;

## 8. Serveurs MCP

Partie « Pour aller plus loin » : recherche, pas de code.

### Comprendre

**C'est quoi, quel problème ça résout ?**

L'agent sait lire les fichiers du repo et lancer des commandes, mais il ne sait rien de l'appli qui tourne : les films en base, qui suit quoi. Un serveur MCP (*Model Context Protocol*, sorti par Anthropic fin 2024) est un programme qui expose des actions et des données à un agent IA, dans un format standard (JSON-RPC). Un seul serveur pour tous les agents (Claude, Cursor, Copilot…), au lieu d'une intégration par outil.

**Qui parle à qui ?**

```
Utilisateur ──> Agent IA (hôte + client MCP) ──> serveur MCP ──> ciné-club (services, modèles, base)
```

L'utilisateur parle à l'agent. L'agent contient un client MCP qui se connecte au serveur MCP. Le serveur MCP appelle le code du ciné-club. L'agent ne touche jamais la base direct : il ne peut faire que ce que le serveur expose. Avec `@jrmc/adonis-mcp`, le serveur MCP est une route `/mcp` du serveur HTTP Adonis : pas de process en plus, on réutilise les modèles et services.

**Tools, resources, prompts**

La différence, c'est qui décide de s'en servir :

- **tool** : une action, avec des paramètres, que le **modèle** décide d'appeler. Ciné-club : `follow_movie(movieId)` ;
- **resource** : une donnée en lecture, avec une URI, que **l'appli hôte (l'agent) ou l'utilisateur** ajoute au contexte. Ciné-club : `movie://42`, la fiche du film 42 (titre, synopsis, date de sortie FR) ;
- **prompt** : un modèle de demande que **l'utilisateur** choisit (souvent avec `/`). Ciné-club : « mes sorties du mois », qui demande à l'agent de lister mes films suivis qui sortent ce mois-ci.

**Différence avec une API REST ? Avec une skill ?**

API REST : faite pour un dev, qui lit la doc et code les appels. Serveur MCP : il se décrit lui-même (nom, description, schéma des paramètres de chaque tool), et c'est le modèle qui lit les descriptions et choisit quoi appeler → la description doit dire **quand** utiliser le tool.

Skill = des instructions, pour faire une tâche avec les outils que l'agent a déjà (ex. la skill « créer un job » envisagée en section 3). MCP = des nouveaux outils, branchés sur un autre système.

**stdio ou HTTP ?**

- **stdio** : l'agent lance le serveur comme un process sur la même machine et lui parle par l'entrée et la sortie standard. Pour un outil de dev en local, un seul utilisateur, pas d'auth ;
- **HTTP** (*Streamable HTTP* dans la spec) : le serveur tourne à une URL, plusieurs utilisateurs s'y connectent à distance. Il faut une auth. C'est le cas du ciné-club en ligne.

### Proposition pour le ciné-club

**Usage** : un membre du ciné-club branche son agent sur le site et lui demande « quels films que je suis sortent ce mois-ci ? », « qu'est-ce qui sort au cinéma en janvier ? », « préviens-moi quand Sonic 4 sort ».

**Tools**

| Tool | Description (ce que lit l'agent) | Paramètres | Renvoie |
| --- | --- | --- | --- |
| `list_upcoming_movies` | Liste les films pas encore sortis en France, du plus proche au plus lointain. À utiliser quand l'utilisateur demande ce qui sort bientôt au cinéma ou cherche un film à suivre. | `before` (date `AAAA-MM-JJ`, optionnel), `limit` (1 à 50, défaut 10) | id, titre, date de sortie FR, suivi ou non par l'utilisateur |
| `list_my_followed_movies` | Liste les films suivis par l'utilisateur connecté, avec leur date de sortie et si l'alerte est déjà partie. À utiliser quand l'utilisateur demande quels films il suit ou ce qui sort parmi eux. | `from`, `to` (dates `AAAA-MM-JJ`, optionnelles) | id, titre, date de sortie FR, alerte envoyée ou non |
| `follow_movie` | Suit un film à venir : l'utilisateur reçoit un email le jour de la sortie. À utiliser seulement quand l'utilisateur demande d'être averti. Refuse un film déjà sorti. | `movieId` (id local, obtenu avec `list_upcoming_movies`) | `followed`, `already_following`, `released` ou film introuvable |

Les 2 premiers en `@isReadOnly()`, `follow_movie` en `@isIdempotent()` (suivre 2 fois = 1 seul suivi, c'est la base qui le garantit).

**Intégration**

- paquet : [`@jrmc/adonis-mcp`](https://github.com/batosai/adonis-mcp) (AdonisJS 7), `node ace add @jrmc/adonis-mcp` → `config/mcp.ts` ;
- les tools dans `app/mcp/tools/`, créés avec `node ace make:mcp-tool` ;
- route dans `start/routes.ts` : `router.mcp()` (`/mcp`) avec `middleware.mcp()` et le middleware d'auth (ordre exact selon le guard, voir `docs/authentication.md` du paquet), transport HTTP ;
- `/mcp` ajouté dans `exceptRoutes` du CSRF (`config/shield.ts`), sinon les requêtes de l'agent sont refusées ;
- on réutilise :
  - `list_upcoming_movies` → scope `upcoming` de `app/models/movie.ts`, la même règle que le rail « Prochainement » ;
  - `list_my_followed_movies` → modèle `MovieFollow` (`alert_sent_at`) + relation `movie` ;
  - `follow_movie` → charge le film, puis `movieFollowService.follow()` de `app/services/movie_follow_service.ts`. Même refus si déjà sorti, pas de doublon, et l'email de confirmation passe par le job `SendFollowConfirmation` dans la queue `mails`. Rien de neuf à écrire pour l'email.
- test en local avec `node ace mcp:inspector`.

**Sécurité**

- savoir qui demande : aujourd'hui `config/auth.ts` n'a qu'un guard session (cookie du navigateur), un agent n'a pas de cookie. Il faut un guard par token :
  - soit les access tokens de `@adonisjs/auth` : guard `access_tokens`, `DbAccessTokensProvider` sur `User`, une migration `auth_access_tokens`, et une page « mes tokens » à créer (l'utilisateur crée un token et le colle dans la config de son agent) ;
  - soit OAuth avec `@adonisjs/sesame` (l'agent ouvre une page de login, l'utilisateur accepte), comme dans la démo [adonis-mcp-sesame](https://github.com/batosai/adonis-mcp-sesame) ;
- l'utilisateur vient toujours de `auth.user`, jamais d'un paramètre `userId` : sinon l'agent pourrait suivre un film à la place de quelqu'un d'autre ;
- on n'expose pas :
  - `movies:sync --all` : un appel TMDB par film (142 en base), risque de limite de débit ;
  - `movies:upcoming` : réécrit le catalogue. Ces deux-là, c'est le travail des planifs, pas d'un membre ;
  - `notify:movie-releases` : envoie les alertes du jour à tous les abonnés, pas juste à l'utilisateur connecté. C'est la planif de 8h qui s'en occupe ;
  - les emails ou les suivis des autres utilisateurs (données perso) ;
  - toute suppression de film ou de compte ;
- prompt injection : l'agent lit des textes qu'on ne contrôle pas (les synopsis viennent de TMDB). Un texte piégé pourrait lui demander une action → peu de tools, tous limités à l'utilisateur connecté.

**Sources**

- <https://modelcontextprotocol.io/> : intro et architecture (hôte, client, serveur) ;
- <https://modelcontextprotocol.io/specification/2026-07-28/server> : tools / resources / prompts, qui contrôle quoi ;
- <https://modelcontextprotocol.io/specification/2026-07-28/basic/transports> : stdio et Streamable HTTP ;
- <https://github.com/batosai/adonis-mcp> et sa doc `docs/authentication.md` : installation, `router.mcp()`, CSRF, auth et Bouncer, transports, inspector ;
- <https://github.com/batosai/adonis-mcp-sesame> : démo OAuth.
