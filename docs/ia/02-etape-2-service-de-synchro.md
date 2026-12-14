# Étape 2 : service de mise à jour d'un film

Sous-agent lancé par l'agent principal. Début 13:34 UTC, fin 13:38 UTC, 42 commandes shell.

## Prompt envoyé au sous-agent

You are working in the AdonisJS 7 project at <repo> (TypeScript, ESM, Lucid on SQLite tmp/db.sqlite3 in WAL mode, `ky` HTTP client, Luxon). Read <repo>/AGENTS.md first and follow it. `@adonisjs/queue` is already installed (step 1), but this step (step 2 of a school assignment) does NOT involve the queue: no job, no ace command yet (those are steps 3 and 5 and will reuse what you write).

## Goal: a service that updates one movie of the database from its TMDB details (endpoint "Movie details", GET `movie/{movie_id}`, https://developer.themoviedb.org/reference/movie-details)

Success criteria from the assignment:
1. Every column that comes from TMDB is updated: title, original_title, overview, poster_path, backdrop_path, release_date, vote_average, vote_count, popularity, original_language (not tmdb_id, not id/timestamps).
2. The service writes to the database ONLY if something changed.
3. It returns the list of changed columns with the old and the new value.
4. The "TMDB movie → model attributes" conversion exists ONCE in the project: the seeder and the sync service both use it.

## Current code (already read, don't re-derive)
- `app/services/tmdb_service.ts`: `TmdbService` with a ky client (prefix TMDB_BASE_URL, bearer token), interface `TmdbMovie`, method `popular(page)` calling `movie/popular` with `language: 'fr-FR'`; default export is a singleton instance.
- `database/seeders/movie_seeder.ts`: fetches 5 popular pages, dedups by TMDB id in a Map, then maps inline `TmdbMovie` → `{ tmdbId, title, originalTitle, overview: movie.overview || null, posterPath, backdropPath, releaseDate: release_date ? DateTime.fromISO(release_date) : null, voteAverage, voteCount, popularity, originalLanguage }` and calls `Movie.updateOrCreateMany('tmdbId', payload)`. Its comments are in French.
- `app/models/movie.ts` extends `MovieSchema` from `#database/schema` (generated file, never edit by hand).
- Lucid dirty tracking: after `movie.merge(attrs)`, `movie.$isDirty` / `movie.$dirty` (changed attrs with new values) and `movie.$original` (values loaded from DB). Lucid compares values with `compareValues` (node_modules/@adonisjs/lucid/build/src/utils/index.js): DateTime via `DateTime.equals`, which also compares zone and locale, everything else via deep equality.

## What to build (design decided, keep it)
1. In `TmdbService`: add `movie(tmdbId: number)` calling `movie/{id}` with `language: 'fr-FR'` (same language as the seeder, otherwise titles/overviews flip language on every sync and are always "changed"). Make the details response type compatible with `TmdbMovie` (details returns the same fields plus more; reuse/extend the interface rather than duplicating it).
2. A single mapping function `TmdbMovie → movie attributes` (pure, exported), e.g. in a new `app/services/movie_sync_service.ts` or a small dedicated file under app/services; pick a clear name. Keep the current normalizations (empty overview → null, empty release_date → null).
3. The sync service: given a `Movie` instance, fetch its TMDB details, merge the mapped attributes, if dirty save, and return an array like `{ column: string, before: unknown, after: unknown }[]` (empty array when nothing changed, and then no save at all). Use the snake_case DB column names or the model attribute names, but be consistent and document which in a short comment.
4. TMDB 404 (movie no longer exists at TMDB) must be distinguishable by callers: steps 3 and 5 need "404 → don't retry, log a warning" and "404 → clear error message + non-zero exit code", while network/5xx/429 errors must stay ordinary thrown errors (they will be retried by the queue). Throw a dedicated, exported error class for the 404 case (ky throws `HTTPError` with `error.response.status`); let every other error propagate unchanged.
5. Refactor the seeder to use the mapping function (behaviour unchanged). Translate the seeder's comments to English while you are in it.
6. Code comments and logs in English.

## Verify (mandatory), then clean up
The project has Japa with suites `unit` (tests/unit/**/*.spec.ts) and `functional`; tests/bootstrap.ts exists. Add a small unit test for the pure mapping function (no network). For the sync service, verify against the real TMDB API and the real DB (tmp/db.sqlite3), with whatever harness works (e.g. a temporary test or `node ace repl` fed through stdin); remove any temporary harness file afterwards:
- pick a movie, save its current row (`sqlite3 tmp/db.sqlite3 "select * from movies where id = N"`), change its title and vote_count with sqlite3, run the service: it must return exactly those columns with old/new values and restore them;
- run it again right away: it must return an empty array and NOT write (check `updated_at` is unchanged). This idempotence check matters: watch out for release_date (DateTime zone/locale equality), float popularity, and overview null vs ''. If a column always shows as changed although the value is the same, fix the normalization, not the comparison.
- call `TmdbService.movie()` on a TMDB id that does not exist (e.g. 999999999) and show the dedicated error is thrown.
- leave the DB in its original state for every row you touched (popularity/votes may legitimately differ after a real sync; that's fine, just report it).
- `npm run typecheck` (only pre-existing errors allowed: providers/api_provider.ts and app/controllers/reviews_controller.ts), `npx eslint` on changed files, `npm test`.

## Rules
- NEVER read, print or cat `.env`.
- Don't edit migrations, don't hand-edit database/schema.ts, don't touch README.md or AGENTS.md.
- Do NOT commit or push.

## Report back
Every file created or modified with a one-line role; the signatures of the public functions/classes you added; the exact verification commands and their relevant output (the change list returned on the modified movie, the empty array on the second run, the 404 error); any normalization you had to add for idempotence and why; anything uncertain or not verified.

## Commandes lancées (descriptions)

- Read service, seeder, model, tests layout
- Read service, seeder, model, tests layout
- Inspect package.json, test config, ky exports
- Inspect package.json, test config, ky exports
- Read Lucid date decorator and migrations
- Read Lucid date decorator and migrations
- Read movies migration and sample DB rows
- Read movies migration and sample DB rows
- Check exceptions dir and eslint config
- Check exceptions dir and eslint config
- Look up Adonis Exception base class signature
- Look up Adonis Exception base class signature
- Check Exception constructor and tsconfig flags
- Check Exception constructor and tsconfig flags
- Find Exception class declaration
- Find Exception class declaration
- Read Exception constructor signature
- Read Exception constructor signature
- Read Exception constructor signature
- Read Exception constructor signature
- Add unit test, run typecheck, eslint, tests
- Re-run eslint and check git status
- Re-run eslint and check git status
- Check DB config, back up DB, save movie 4 row
- Check DB config, back up DB, save movie 4 row
- Check commands directory and manifest
- Check commands directory and manifest
- Create temporary ace harness and fetch details
- Baseline sync of movie 4
- Baseline sync of movie 4
- Tamper movie 4 and run sync
- Tamper movie 4 and run sync
- Second sync run and 404 check
- Second sync run and 404 check
- Tamper release_date and overview, run sync
- Tamper release_date and overview, run sync
- Sync all movies twice and compare
- Sync all movies twice and compare
- Restore movies rows from backup and diff
- Restore movies rows from backup and diff
- Remove harness, rerun checks
- Remove harness, rerun checks

## Rapport rendu par le sous-agent

The sync service is built and works against the real TMDB API and the real `tmp/db.sqlite3`. I restored every `movies` row from a backup afterwards, so all rows are byte-identical to before. Nothing is committed.

## Files
- `app/services/tmdb_service.ts` (modified): adds `movie(tmdbId)` for `GET movie/{id}`. Both `popular()` and `movie()` now use a shared `LANGUAGE = 'fr-FR'` constant. Adds the `TmdbMovieDetails` interface and translates the one French comment.
- `app/services/tmdb_movie_mapper.ts` (new): the single TMDB → model conversion, a pure function.
- `app/services/movie_sync_service.ts` (new): the sync service.
- `app/exceptions/tmdb_movie_not_found_exception.ts` (new): the dedicated 404 error. It follows the Adonis `app/exceptions` convention and extends `Exception` from `@adonisjs/core/exceptions`.
- `database/seeders/movie_seeder.ts` (modified): now calls `.map(toMovieAttributes)`, comments translated to English, and the `luxon` import is removed.
- `tests/unit/tmdb_movie_mapper.spec.ts` (new): 2 unit tests, no network. They check that every field is mapped, and that an empty overview or empty `release_date` becomes null.

## Public signatures
- `export interface TmdbMovieDetails extends TmdbMovie { runtime: number | null; status: string; tagline: string; genres: { id: number; name: string }[] }`. The real API returns `tagline` as `""`, not null.
- `TmdbService.movie(tmdbId: number): Promise<TmdbMovieDetails>`
  - It throws `TmdbMovieNotFoundException` only on a 404, with the ky `HTTPError` as `cause`.
  - Every other error is rethrown unchanged.
  - ky's default retries (429/5xx on GET) still apply.
- `export default class TmdbMovieNotFoundException extends Exception`
  - `static status = 404`, `static code = 'E_TMDB_MOVIE_NOT_FOUND'`, `readonly tmdbId: number`.
  - `constructor(tmdbId: number, options?: ErrorOptions)`.
- In the mapper:
  - `export type MovieAttributes = Pick<Movie, 'tmdbId' | 'title' | 'originalTitle' | 'overview' | 'posterPath' | 'backdropPath' | 'releaseDate' | 'voteAverage' | 'voteCount' | 'popularity' | 'originalLanguage'>`
  - `export function toMovieAttributes(movie: TmdbMovie): MovieAttributes`
- In the sync service:
  - `export interface MovieChange { column: string; before: unknown; after: unknown }`
  - `export class MovieSyncService { constructor(tmdbService: TmdbService = tmdb); sync(movie: Movie): Promise<MovieChange[]> }`
  - The default export is a singleton instance.

How `sync()` behaves:
- **Column names:** `column` is the snake_case database column name (`Movie.$getColumn(attr).columnName`). This is documented in a comment.
- **Date values:** dates in `before`/`after` are ISO date strings (`"2026-10-19"`), not `DateTime` objects, so the list can be logged or displayed as is.
- **Diff and save:** the diff is read from `$dirty`/`$original` before `save()`. When nothing changed it returns `[]` and makes no save call.
- **`tmdb_id`:** the merge includes it, but it never shows as changed because it is the id that was just fetched. I first destructured it out, but the project's ESLint naming rule rejects `_tmdbId`.

## Verification
I used a temporary ace command, `commands/tmp_sync_check.ts`, run with `node ace tmp:sync-check <mode>`. It and the `commands/` folder are now deleted. Before starting I backed up the database with `sqlite3 tmp/db.sqlite3 ".backup <scratchpad>/db_before.sqlite3"` and saved row 4 (Clayface, tmdb 1400940).

1. **Baseline sync of movie 4:** returned `CHANGES []`, and `updated_at` stayed at `12:41:16`.
2. **Changed title and vote count:** I ran `sqlite3 tmp/db.sqlite3 "update movies set title='Titre modifié', vote_count=1 where id=4"`, then the sync. It returned exactly two entries:
   ```
   [{ "column": "title", "before": "Titre modifié", "after": "Clayface" },
    { "column": "vote_count", "before": 1, "after": 1037 }]
   ```
   The row came back as `4|Clayface|1037|2026-12-14 13:37:13`.
3. **Immediate second run:** returned `CHANGES []`, and `updated_at` was still `13:37:13`, so nothing was written.
4. **Changed `release_date` and `overview`:** I set `release_date='2020-01-01', overview=null`. The sync returned `overview` (before `null`, after the full text) and `release_date` (before `"2020-01-01"`, after `"2026-10-19"`).
5. **Whole catalogue, twice:**
   - First pass: `MOVIES 99 CHANGED 47 BY COLUMN {"vote_average":20,"vote_count":43,"backdrop_path":1}`. These are real TMDB changes since the 12:41 seed.
   - Second pass: `MOVIES 99 CHANGED 0 BY COLUMN {}`, and `max(updated_at)` was unchanged.
   - That covers the 4 rows with a null overview, every `release_date` and the float columns.
6. **404:** `tmdb.movie(999999999)` gave `ERROR TmdbMovieNotFoundException E_TMDB_MOVIE_NOT_FOUND 404 999999999 TMDB movie 999999999 not found` with `CAUSE HTTPError 404`.
7. **Restore:** I updated every `movies` row from the attached backup. An `EXCEPT` in both directions returns 0 rows, and row 4 diffs identical to the saved copy, `updated_at` included. So the 47 real vote/backdrop updates were rolled back too.
8. **Checks:**
   - `npm run typecheck`: only the two existing errors (`app/controllers/reviews_controller.ts`, `providers/api_provider.ts`).
   - `npx eslint` on the changed files: clean.
   - `npm test`: 2 passed.

## Normalization for idempotence
None was needed beyond the existing two (empty overview → null, empty `release_date` → null). Details:
- **`DateTime` equality:** Lucid loads a date with `DateTime.fromSQL('YYYY-MM-DD')` and the mapper builds it with `DateTime.fromISO`. Both give local midnight with the same zone and locale, so `equals` holds.
- **Floats:** they round-trip exactly through SQLite REAL.
- **Language:** using the same `fr-FR` language in both calls is what keeps titles and overviews stable.

## Not verified
- I did not re-run the seeder after the refactor, because it would hit TMDB and rewrite the catalogue. Typecheck passes and the mapping is the same code moved, but its behaviour was not checked by running it.
- I did not exercise network, 5xx or 429 errors. They are rethrown by code inspection only.
- The extra `TmdbMovieDetails` fields (`runtime`, `status`, `genres`) are typed from one real response. Whether `runtime` can be null or 0 was not checked.
- I did not read `.env.test`. That is why the harness was an ace command (dev environment) rather than a Japa test.
