# Étape 5 : commande movies:sync

Sous-agent lancé par l'agent principal. Début 13:53 UTC, fin 13:56 UTC, 59 commandes shell.

## Prompt envoyé au sous-agent

You are working in the AdonisJS 7 project at <repo> (TypeScript, ESM, Lucid on SQLite tmp/db.sqlite3 in WAL mode). Read <repo>/AGENTS.md first and follow it. This is step 5 of a school assignment: the ace command `movies:sync`.

## Already in place (don't re-derive, don't modify)
- `app/services/movie_sync_service.ts`: default export singleton, `sync(movie: Movie): Promise<MovieChange[]>` where `MovieChange = { column: string (snake_case DB column), before: unknown, after: unknown }` (dates as ISO strings); empty array = already up to date, nothing written. Throws `TmdbMovieNotFoundException` (`app/exceptions/tmdb_movie_not_found_exception.ts`, has `tmdbId`) on TMDB 404; other errors (network, 5xx, 429) propagate unchanged (ky has `retry: 0`).
- Jobs (queue `tmdb`): `app/jobs/sync_movie.ts` `SyncMovie` (payload `{ movieId }`, local id; `SyncMovie.dispatch({ movieId }).run()`), `app/jobs/sync_all_movies.ts` `SyncAllMovies` (payload `{}`, fans out one SyncMovie per movie). `npm run worker` processes them. `start/scheduler.ts` schedules SyncAllMovies nightly (id 'sync-all-movies'); don't touch it.
- Local ace commands are auto-loaded from `commands/` (a temporary command there worked in previous steps). `node ace make:command` exists. The project has no `commands/` folder yet.

## Spec (from the assignment)
| Usage | Effect |
| `node ace movies:sync 42` | Updates movie 42 RIGHT NOW (in the command process, through the sync service) and prints a table of the changes. |
| `node ace movies:sync 42 --queue` | Puts the SyncMovie job in the queue; the worker processes it. |
| `node ace movies:sync --all` | Launches the full update now (dispatch SyncAllMovies; the worker processes it). |
Success criteria:
- A movie already up to date prints an explicit message instead of an empty table.
- An unknown id, a movie absent from TMDB (404), or a call with neither an id nor `--all` print a clear error and the command ends with a NON-ZERO exit code (`this.exitCode = 1`). Also handle: non-numeric id, id together with `--all` (conflict), `--queue` with `--all` (accept it, --all always goes through the queue, or reject clearly: pick one and say which), and a TMDB network/5xx error in immediate mode (clear error, exit code 1).
- Long overviews (synopsis) are truncated in the table (e.g. ~60 chars with an ellipsis); keep other values readable (null shown as e.g. "—").

## Implementation notes
- `commands/movies_sync.ts`, class `MoviesSync`, `static commandName = 'movies:sync'`, a description, `static options = { startApp: true }`. Optional positional arg `movieId` (`@args.string({ required: false })` or number parsing yourself), boolean flags `--queue` and `--all` with descriptions. Use `this.ui.table()` for the change table (headers like Colonne / Avant / Après) and `this.logger.success/info/error` for messages.
- Text shown to the user in the terminal is in French (it is UI); code comments in English.
- Show the movie title in messages (e.g. `Film 42 « Dune » déjà à jour.`, `Film 42 mis en file (queue tmdb). Le worker va le traiter.`).
- Keep the command thin: no TMDB/business logic in it beyond calling the service or dispatching jobs.

## Verify (mandatory) and report exit codes
Back up the DB first: `sqlite3 tmp/db.sqlite3 ".backup <scratchpad>/db_step5_before.sqlite3"`. For each case show the output and `echo $?`:
1. change a movie's title and overview with sqlite3 → `node ace movies:sync <id>` → table with title and a truncated overview; DB restored.
2. same command again → explicit "déjà à jour" message, exit 0.
3. unknown id (e.g. 999999) → error, exit ≠ 0.
4. 404: temporarily set a movie's tmdb_id to 999999999 → error, exit ≠ 0; restore tmdb_id.
5. no args → error, exit ≠ 0. Non-numeric id and id + --all → error, exit ≠ 0.
6. `<id> --queue` with `npm run worker` running in the background (log to the scratchpad dir) → command returns at once, worker log shows the SyncMovie for that id.
7. `--all` with the worker running → worker log shows `dispatched 99 SyncMovie job(s)` and they are processed.
8. `node ace list` shows movies:sync with its description; `node ace movies:sync --help` shows the arg and flags.
9. `npm run typecheck` (only pre-existing errors allowed: providers/api_provider.ts and app/controllers/reviews_controller.ts; note the script chains two tsc runs with &&, so run `npx tsc --noEmit -p inertia/tsconfig.json` separately too), `npx eslint commands/`, `npm test`.
Leave the movies table as in the backup or report what legitimately changed; leave queue_jobs empty; keep the 'sync-all-movies' row in queue_schedules.

## Rules
- You may read .env if needed but never print secrets, never commit it.
- Don't edit migrations, database/schema.ts, README.md, AGENTS.md, app/jobs/*, app/services/*, start/scheduler.ts.
- Do NOT commit or push. No temporary files left in the repo, no process left running (stop only the ones you started).

## Report back
Files created with role; the command's signature (args/flags) and each message it can print; the decisions you made for the edge cases; the evidence for 1–9 with exit codes; anything uncertain or not verified.

## Commandes lancées (descriptions)

- Read service, jobs, exception, package config
- Read service, jobs, exception, package config
- Inspect model, schema, core ace commands
- Inspect model, schema, core ace commands
- Look at a queue command example and DB state
- Look at a queue command example and DB state
- Back up DB, check console entrypoint
- Back up DB, check console entrypoint
- Check for running workers or servers
- Find dispatch return type
- Find dispatch return type
- Read dispatch run() typing
- Read dispatch run() typing
- Fix label wording, format, lint, typecheck
- Fix label wording, format, lint, typecheck
- Run both typechecks
- Run both typechecks
- Check list and help output
- Check list and help output
- Inspect ace list output
- Inspect ace list output
- Check list command flags, AGENTS.md diff stat
- Check list command flags, AGENTS.md diff stat
- Run list with a pseudo-TTY
- Run list with a pseudo-TTY
- Check agent env vars affecting list format
- Check agent env vars affecting list format
- Re-check help section
- Re-check help section
- Case 1: drift a movie then sync it now
- Case 1: drift a movie then sync it now
- Cases 2 and 3: up to date, unknown id
- Cases 2 and 3: up to date, unknown id
- Case 4: TMDB 404 then restore tmdb_id
- Case 4: TMDB 404 then restore tmdb_id
- Case 5: argument validation errors
- Case 5: argument validation errors
- Case 5: id with --all conflict
- Case 5: id with --all conflict
- Find TMDB env var names
- Find TMDB env var names
- Network and 5xx errors in immediate mode
- Network and 5xx errors in immediate mode
- Confirm stub server gone and queue empty
- Start queue worker in background
- Start queue worker in background
- Read worker log so far
- Case 6: dispatch SyncMovie via --queue
- Case 6: dispatch SyncMovie via --queue
- Case 7: dispatch full sync with --all
- Case 7: dispatch full sync with --all
- Wait for queue drain and summarise worker log
- Wait for queue drain and summarise worker log
- Lint the command and run tests
- Lint the command and run tests
- Read drain summary and git status
- Confirm cleanup and compare movies with backup
- Show AGENTS.md diff and command signature
- Show AGENTS.md diff and command signature

## Rapport rendu par le sous-agent

## Step 5 report: `movies:sync` ace command

The command is in place and all nine checks pass. Every error case exits with code 1, and the success and dispatch cases exit with 0. Nothing was committed and nothing is left running.

### File created
- `<repo>/commands/movies_sync.ts` (new `commands/` folder, picked up automatically) contains class `MoviesSync`.
  - `commandName = 'movies:sync'` and `options = { startApp: true }`, with a French description and a `help` block of three usage examples.
  - The command stays thin: it calls `movieSyncService.sync(movie)` in immediate mode, or dispatches `SyncMovie` / `SyncAllMovies`.
  - Two local helpers do no business logic:
    - `parseMovieId` accepts only `^\d+$`, a safe integer above 0.
    - `formatValue` shows null, undefined and '' as "—". It collapses whitespace, so a multi-line overview stays on one row, and cuts any string longer than 60 characters to 59 plus "…" (title, overview and the rest).

No other file was edited.

### Signature
`node ace movies:sync [<movie-id>] [--queue] [--all]`
- `movie-id` is an optional string argument: the local `movies.id`, not the TMDB id.
- `--queue` (boolean) dispatches `SyncMovie` instead of syncing in the process.
- `--all` (boolean) dispatches `SyncAllMovies`.

### Messages
Success, exit 0:
- `[ success ] Film 2 « Avengers : Doomsday » mis à jour : 2 colonne(s) modifiée(s).`, followed by a table with the headers Colonne / Avant / Après. The title in this message is the one after the sync.
- `[ success ] Film 2 « Avengers : Doomsday » déjà à jour.`
- `[ success ] Film 2 « … » mis en file (queue tmdb, job <uuid>). Le worker va le traiter.`
- `[ success ] Mise à jour complète mise en file (queue tmdb, job <uuid>). Le worker va créer un job SyncMovie par film.`
- `[ info ] --queue est implicite avec --all : la mise à jour complète passe toujours par la queue.` This is printed only when both flags are given.

Errors, exit 1:
- `Indiquez l’id du film à mettre à jour (node ace movies:sync 42) ou --all pour tout le catalogue.`
- `Id de film invalide : « abc ». Attendu : un entier positif.`
- `Indiquez soit un id de film, soit --all, pas les deux.`
- `Film 999999 introuvable dans la base.`
- `Film 3 « … » absent de TMDB (tmdb_id 999999999). Rien n’a été modifié.`
- `Échec de la mise à jour du film 2 « … » : <error message>. Rien n’a été modifié. Réessayez plus tard, ou utilisez --queue pour profiter des réessais automatiques.` The error message includes the request URL but not the bearer token.

### Edge-case decisions
- **`--all` with `--queue`:** accepted. `--all` always goes through the queue, and an info line says so.
- **Id with `--all`:** rejected as a conflict, even when `--queue` is also given.
- **Invalid ids:** "abc", "4.5", "0" and "-5" are rejected as invalid.
- **Unknown id with `--queue`:** the movie's existence is checked before dispatch, so it gets the same "introuvable" error and nothing is queued.
- **Network or 5xx error in immediate mode:** clear error and exit 1. Any error other than a TMDB 404 is handled the same way.

### Evidence
1. **Change table.** I set movie 2's title to 'Titre modifié' and gave it a long fake overview, then ran `movies:sync 2`. It printed the success line and a two-row table (title, overview), with both overview cells cut at 60 characters ending in "…". Exit 0. Title and overview match the backup again; only `updated_at` moved.
2. **Already up to date.** The same command again printed `Film 2 « Avengers : Doomsday » déjà à jour.` Exit 0.
3. **Unknown id.** `movies:sync 999999` printed the "introuvable dans la base" error. Exit 1.
4. **TMDB 404.** With movie 3's `tmdb_id` set to 999999999, it printed the "absent de TMDB (tmdb_id 999999999)" error. Exit 1. The `tmdb_id` is restored to 1301248.
5. **Bad arguments.** No argument, `abc`, `4.5`, `0`, `-- -5`, `2 --all` and `--all 2 --queue` all printed the error messages above. Exit 1 each time.
   - **Extra, network/5xx:** with `TMDB_BASE_URL=http://127.0.0.1:9/3` (network error) and a one-shot local stub answering 503, both printed the "Échec de la mise à jour…" error. Exit 1, and the row was unchanged.
6. **`--queue`.** With the worker running (log at `<scratchpad>/worker_step5.log`), I drifted movie 2's title and ran `movies:sync 2 --queue`. It returned in about 0.33 s with exit 0. The worker log shows `movie 2 synced, 1 column(s) changed: title`.
7. **`--all`.** `movies:sync --all --queue` printed the info line and the success line, exit 0, in about 0.3 s. The worker log shows `dispatched 99 SyncMovie job(s)`, then `queue_jobs` went back to 0 with no warn, error or failed lines.
   - The 99 SyncMovie jobs left no line of their own: all films were already up to date, and that message is logged at debug level.
8. **`list` and `--help`.**
   - Run inside this agent session, `node ace list` prints JSON because ace detects the agent environment. That JSON lists movies:sync with its description, argument and flags.
   - With the agent variables removed, `node ace list movies` shows the normal `movies:sync  Met à jour un film depuis TMDB …` line.
   - `node ace movies:sync --help` shows `[<movie-id>]`, `--queue`, `--all` and the help examples.
9. **Checks.**
   - `npx tsc --noEmit` and `npx tsc --noEmit -p inertia/tsconfig.json` report only the known errors in `providers/api_provider.ts` and `app/controllers/reviews_controller.ts`.
   - `npx eslint commands/` exits 0, and Prettier reports the file as formatted.
   - `npm test`: 2 passed.

### Final state
- **Movies table:** all data columns are identical to the backup (`<scratchpad>/db_step5_before.sqlite3`). The only difference is movie 2's `updated_at` (13:50:06 → 13:55:56), from the legitimate re-syncs after my test changes.
- **Queue tables:** `queue_jobs` is empty and `queue_schedules` still has `sync-all-movies`.
- **Processes:** I stopped the worker I started; the 503 stub served one request and exited. No `queue:work` process remains.

### Not verified, or worth knowing
- **Per-job processing in step 7** is shown only by the queue emptying and the absence of errors. I did not rerun the worker at debug level to see the 99 per-movie "already up to date" lines.
- **TMDB 429 and real 5xx** were not tested against TMDB itself, only through the local stub and a closed port. They take the same code path.
- **`AGENTS.md` was changed during my run by someone else.** Four lines now appear under the TP constraints (schedules only in `start/scheduler.ts` with a fixed id and Europe/Paris timezone; TMDB jobs on the `tmdb` queue, no ky retry). I did not touch it, but it now shows as modified in `git status`.
