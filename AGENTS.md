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

## Contraintes du TP

- Tout le travail en arrière-plan passe par `@adonisjs/queue` (driver database).
  Interdits : `cron` système, `node-cron`, `setInterval`, traitement lancé
  pendant une requête HTTP.
- Emails : `@adonisjs/mail`.

## Conventions

- Commits : Conventional Commits en anglais, `type(scope): message`.
- Fichiers en `snake_case`, classes en `PascalCase`.
- Commentaires de code, logs et messages de commit en anglais ; le texte affiché dans l'interface reste en français.

## Interdits

- Ne jamais lire, afficher ni commiter `.env` (clés TMDB).
- Ne jamais modifier une migration déjà jouée : créer une nouvelle migration.
- Ne pas commiter `.claude/` ni de fichier de réglages locaux.
