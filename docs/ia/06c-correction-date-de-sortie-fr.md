# Correction : date de sortie FR écrasée par la synchro

Sous-agent lancé par l'agent principal. Début 14:01 UTC, fin 14:03 UTC, 38 commandes shell.

## Prompt envoyé au sous-agent

You are working in the AdonisJS 7 project at <repo> (TypeScript, ESM, Lucid on SQLite tmp/db.sqlite3, ky, Luxon). Read <repo>/AGENTS.md first and follow it.

## Bug to fix
Two TMDB sources disagree on `release_date`:
- `TmdbService.upcoming(page)` (GET `movie/upcoming?region=FR&language=fr-FR`) returns the FRENCH theatrical release date. The upcoming import (`app/services/upcoming_import_service.ts`, nightly at 02:30 Paris) stores it.
- `TmdbService.movie(tmdbId)` (GET `movie/{id}?language=fr-FR`, used by `app/services/movie_sync_service.ts` → `SyncMovie` jobs, nightly at 03:00, and `node ace movies:sync`) returns the PRIMARY (worldwide) release date.
Observed: running `node ace movies:sync <id>` on freshly imported upcoming movies changed release_date e.g. 2027-01-06 → 2026-12-10, 2026-12-23 → 2026-11-06, 2027-01-06 → 2026-05-29. So every night the date flips, and upcoming French releases look already released after the 03:00 sync. The app is about French cinema releases (upcoming rail, and day-of-release email alerts for France), so the stored release_date must be the French release date whenever TMDB has one.

## Fix (design decided)
- In `TmdbService.movie()`, request `append_to_response=release_dates` (see https://developer.themoviedb.org/reference/movie-release-dates : `release_dates.results[]` with `iso_3166_1` and `release_dates[]` items having `release_date` (ISO datetime), `type` (1 Premiere, 2 Theatrical limited, 3 Theatrical, 4 Digital, 5 Physical, 6 TV), `certification`, `note`).
- Pick the French theatrical date: among the `FR` entries, the earliest of type 3; if none, the earliest of type 2; take its date part (`YYYY-MM-DD`; check whether the datetime has a time/offset that could shift the day — compare with what the upcoming endpoint returns for the same movie and use the date that matches). If there is no FR theatrical date, keep the primary `release_date` from the details as today.
- Put this choice in ONE small exported pure function (e.g. `frenchReleaseDate(details)` in tmdb_service.ts or a small helper file), and make `movie()` return details whose `release_date` is already that date, so `toMovieAttributes` (the single TMDB→model mapper) and the sync service stay unchanged. Type the `release_dates` part on `TmdbMovieDetails`.
- Use the same region constant as `upcoming()` (`REGION = 'FR'` already exists in tmdb_service.ts).
- Add network-free unit tests for the pure function (type 3 preferred over 2, earliest wins, other countries ignored, fallback to primary date). Existing tests are in tests/unit/.
- Comments in English.

## Verify (mandatory)
1. For the movies that were changed by the test above, the DB now has their primary dates. Run `node ace movies:upcoming` (re-imports the French dates), then `node ace movies:sync <id>` on the same imported movies (ids > 99, e.g. the first 8 by id): release_date must NOT change any more ("déjà à jour" or only vote/popularity changes). Show the outputs.
2. Run the full sync once in-process to settle everything: `node ace movies:sync --all` needs the worker; instead start `npm run worker` in the background (log under <scratchpad>), run `node ace movies:sync --all`, wait until queue_jobs is empty, stop the worker. Then run `node ace movies:upcoming` again and then the full sync again: report how many movies changed release_date in this SECOND round (must be 0, i.e. import and sync agree). Use `select id, release_date from movies` snapshots before/after to count.
3. Report the future count: `select count(*) from movies where release_date >= date('now','localtime')` before and after.
4. `npm run typecheck`, `npx tsc --noEmit -p inertia/tsconfig.json` (only pre-existing errors in providers/api_provider.ts and app/controllers/reviews_controller.ts), `npx eslint` on changed files, `npm test`.
Leave queue_jobs empty and keep the two schedule rows. Keep the synced data (it is real data).

## Rules
- You may read .env if needed but never print secrets, never commit it.
- Only modify app/services/tmdb_service.ts (+ an optional new helper file) and tests. Don't touch README.md, AGENTS.md, migrations, schema.ts, jobs, commands, scheduler.
- Do NOT commit or push. No temp files in the repo, no process left running.

## Report back
Files changed with role; the function signature and selection rule; whether the FR datetime needed any timezone handling and why; evidence for 1–4 with numbers; anything uncertain.

## Commandes lancées (descriptions)

- Read TMDB service and existing tests
- Read TMDB service and existing tests
- Read mapper tests, sync service, scripts
- Read mapper tests, sync service, scripts
- Inspect DB state
- Inspect DB state
- Fetch TMDB release_dates for sample movies
- Fetch TMDB release_dates for sample movies
- Find usages of TmdbMovieDetails
- Find usages of TmdbMovieDetails
- Add frenchReleaseDate and use it in movie()
- Add frenchReleaseDate and use it in movie()
- Add unit tests, format, lint, typecheck
- Add unit tests, format, lint, typecheck
- Inertia typecheck and run tests
- Inertia typecheck and run tests
- Snapshot DB and check git status
- Snapshot DB and check git status
- Run upcoming import and diff dates
- Run upcoming import and diff dates
- Sync first 8 imported movies one by one
- Sync first 8 imported movies one by one
- Start queue worker in background
- Run full sync and wait for queue to empty
- Start queue worker in background
- Run full sync and wait for queue to empty
- Summarize worker log and round 1 diff
- Summarize worker log and round 1 diff
- Check worker log for errors
- Check worker log for errors
- Round 2 import + full sync, count date changes
- Round 2 import + full sync, count date changes
- Final state checks
- Final state checks
- Inspect unexpected change to movie model
- Inspect unexpected change to movie model
- Re-run typecheck and tests with current tree
- Re-run typecheck and tests with current tree

## Rapport rendu par le sous-agent

## Result
The fix works. Once the import and the full sync had each run once to settle the data, a second import followed by a second full sync changed 0 `release_date` values. Nothing is committed or pushed. No process is left running, `queue_jobs` is empty, and both schedule rows are still there (`import-upcoming-movies`, `sync-all-movies`).

## Files changed
- `<repo>/app/services/tmdb_service.ts`
  - Adds `release_dates: { results: TmdbCountryReleaseDates[] }` to `TmdbMovieDetails`, plus the exported `TmdbCountryReleaseDates` interface and `TMDB_RELEASE_TYPE` constants (types 1 to 6).
  - Adds the exported pure function `frenchReleaseDate`.
  - `movie()` now sends `append_to_response: 'release_dates'` and returns `{ ...details, release_date: frenchReleaseDate(details) }`.
  - `REGION` keeps its value; only its comment changed.
  - `toMovieAttributes` and the sync service are untouched.
- `<repo>/tests/unit/french_release_date.spec.ts` (new): 7 tests with no network calls. They cover type 3 chosen over type 2, falling back to the earliest type 2, the earliest type 3 winning, types 1/4/5/6 ignored, other countries (US, BE) ignored, the UTC-midnight datetime keeping its day, and falling back to the primary date (no entries, or only a US or FR premiere).

## Signature and rule
`export function frenchReleaseDate(details: Pick<TmdbMovieDetails, 'release_date' | 'release_dates'>): string`

It looks only at the entry whose `iso_3166_1 === REGION` ('FR'). It returns the earliest date of type 3; if there is none, the earliest of type 2; otherwise `details.release_date` (the primary date). The date is `release_date.slice(0, 10)`.

## Timezone
No timezone handling was needed. For the movies I checked (1532610, 1286656, 1553969), TMDB returns the FR dates as `YYYY-MM-DDT00:00:00.000Z`, and the date part matches the upcoming endpoint exactly (2027-01-06, 2026-12-23, 2027-01-06). The function keeps the string's date part and does not parse it. Parsing it into a local zone west of UTC would move it to the day before. All 46 upcoming movies agree after round 2, which supports this for the whole list.

## Evidence
**1. The 8 affected movies.** `movies:upcoming` added 0 movies, updated 46 and skipped 3. It restored the French dates: id 100 went 2026-12-10 → 2027-01-06, 102 2026-11-06 → 2026-12-23, 104 2026-12-24 → 2027-01-06, 106 2026-05-29 → 2027-01-06, 107 2026-12-03 → 2026-12-30.
Then `movies:sync` on ids 100 to 107:
- 101 to 107 each printed « déjà à jour ».
- 100 « Tabloïd » changed only vote_average (6.3 → 6.9) and vote_count (10 → 9).

The `release_date` snapshot diff was empty.

**2. Two rounds of full sync, with `npm run worker` in the background.**
- Round 1 (`movies:sync --all`): 142 SyncMovie jobs, no warnings or errors, queue drained. 48 movies changed `release_date`, all of them ids below 100 (the catalogue seeded from `popular`, which had primary dates). Examples: 90 2026-01-21 → 2026-10-21, 91 2026-12-03 → 2027-01-13, 12 1990-11-16 → 1990-12-19.
- Round 2: `movies:upcoming` changed 0 dates, and the full sync (142 jobs) changed 0 dates, so **0 in round 2**. The only round-2 changes were vote_average/vote_count on movies 2, 10, 100 and 111.
- Worker log: `<scratchpad>/worker.log`. Snapshots are in the same folder (`snap*.txt`).

**3. Future count** (`release_date >= date('now','localtime')`): 44 before, 48 after the first import, **50** at the end.

**4. Checks**
- `npx tsc --noEmit` and `npx tsc --noEmit -p inertia/tsconfig.json`: during my work, only the two known errors (providers/api_provider.ts, reviews_controller.ts).
- `npx eslint` on the two changed files: clean.
- `npm test`: 13/13 passed (7 new).

## Uncertain or to flag
- **`app/models/movie.ts` was modified by someone else around 15:03, while I was working.** It was not in the initial git status and I did not touch it; the change adds `upcoming`/`released` scopes and `isUpcomingRelease`. A typecheck rerun now shows a new error at `app/models/movie.ts(43,76)` (`ModelQueryBuilderContract<LucidModel>` is not assignable to `typeof Movie` inside the `released` scope's `whereNot` subquery). The reviews_controller error no longer appeared in that rerun. These errors belong to that concurrent work, not to this fix.
- The seeder uses `popular()`, which carries primary dates. A fresh `db:seed` would store primary dates again until the next sync corrects them (the seeder was out of scope).
- vote_average/vote_count also go back and forth between the list endpoints and the details endpoint (for example movie 100: 6.3 vs 6.9), so the import and the sync rewrite them every night. That is cosmetic, but it shows up as "changes" in the logs.
- Older films now get their first French theatrical date (for example 1977-05-25 → 1977-10-19). That is the intended rule. A film with no type 3 or type 2 entry for FR keeps the primary date.
