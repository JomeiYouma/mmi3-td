# AGENTS.md

Ciné-club : catalogue de films importé depuis TMDB. TP MMI3 « synchroniser le
catalogue avec TMDB et alerter les utilisateurs ».

## Stack

- AdonisJS 7 (TypeScript, ESM), Lucid ORM sur SQLite (`tmp/db.sqlite3`).
- Front : Inertia + React (`inertia/pages`, `inertia/components`).
- Client HTTP TMDB : `ky`, encapsulé dans `app/services/tmdb_service.ts`.
- Dates : Luxon. `release_date` est `AAAA-MM-JJ` côté TMDB, `DateTime` côté modèle.

## Organisation

- `app/models/` : les modèles héritent des classes générées dans `database/schema.ts`.
  Ce fichier est régénéré après chaque migration : ne jamais l'éditer à la main.
- `app/services/` : logique métier (appels TMDB, conversion TMDB → modèle).
- `app/transformers/` : sérialisation des modèles vers les pages Inertia.
- `database/seeders/` : import initial des films et des utilisateurs de test.

## Commandes

- `npm run dev` : serveur HTTP avec HMR (port 3333).
- `node ace migration:run`, `node ace db:seed`.
- `npm run typecheck`, `npm run lint`, `npm test`.
- `npm run worker` : worker `@adonisjs/queue` (`queue:work --all-queues`), écoute
  les files `default`, `tmdb` (jobs TMDB) et `mails`, déclarées dans `config/queue.ts`.
- `npx -y maildev` : SMTP de test sur le port 1025, emails sur http://localhost:1080.

## Contraintes du TP

- Tout le travail en arrière-plan passe par `@adonisjs/queue` (driver database).
  Interdits : `cron` système, `node-cron`, `setInterval`, traitement lancé
  pendant une requête HTTP.
- Emails : `@adonisjs/mail`, envoyés par des jobs de la file `mails`, jamais pendant la
  requête HTTP ni avec `mail.sendLater()` (gardé en mémoire, perdu au redémarrage).
- Planifications dans `start/scheduler.ts` uniquement, toujours avec un `id` fixe
  et `.timezone('Europe/Paris')` (le défaut est UTC).
- Jobs TMDB dans la file `tmdb`. Pas de retry dans `ky` (`retry: 0`) : les
  retries sont gérés par la file.

## Conventions

- Commits : Conventional Commits en anglais, `type(scope): message`.
- Fichiers en `snake_case`, classes en `PascalCase`.
- Commentaires de code, logs et messages de commit en anglais ; le texte affiché dans l'interface reste en français.

## Méthode de travail

- Le TP avance étape par étape. Avant chaque étape, l'agent explique les notions
  AdonisJS utilisées (pas Git) et ce que le README attend.
- Génération de code : l'agent principal ne code pas lui-même. Il rédige un
  prompt pour un sous-agent (objectif, fichiers, critères de réussite du sujet)
  et relit le résultat avant de le présenter.
- `README.md` : rédigé par l'étudiant. L'agent n'y insère que le texte dicté,
  sans le reformuler.

## Interdits

- Ne jamais lire, afficher ni commiter `.env` (clés TMDB).
- Ne jamais modifier une migration déjà jouée : créer une nouvelle migration.
- Ne pas commiter `.claude/` ni de fichier de réglages locaux.
