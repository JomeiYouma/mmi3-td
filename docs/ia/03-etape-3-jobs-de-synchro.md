# Étape 3 : jobs SyncMovie / SyncAllMovies

Sous-agent lancé par l'agent principal. Début 13:41 UTC, fin 13:49 UTC, 86 commandes shell.

## Prompt envoyé au sous-agent

You are working in the AdonisJS 7 project at <repo> (TypeScript, ESM, Lucid on SQLite tmp/db.sqlite3 in WAL mode, `ky`, Luxon). Read <repo>/AGENTS.md first and follow it. This is step 3 of a school assignment: the background jobs that synchronize the catalogue with TMDB.

## Already in place (don't re-derive)
- `@adonisjs/queue` 0.7.0 (on `@boringnode/queue` 0.9.1) with the database driver. `config/queue.ts` declares a `tmdb` queue (`queues: { tmdb: {} }`); `npm run worker` = `node ace queue:work --all-queues` (listens to default + tmdb). Jobs live in `app/jobs/` (alias `#jobs/*`), auto-loaded from `locations`. `node ace make:job <name>` exists. Job stub shape: `export default class X extends Job<Payload> { static options: JobOptions = { queue: 'default', maxRetries: 3 }; async execute() {...}; async failed(error: Error) {...} }` (imports `Job` from '@adonisjs/queue', `JobOptions` from '@adonisjs/queue/types'). Backoff helpers (`exponentialBackoff`, `linearBackoff`, `fixedBackoff`) and the retry resolution order are documented in node_modules/@boringnode/queue/build/*.d.ts; check there how to set `backoff` per job and how to dispatch one job and many jobs at once (batch dispatch), and whether dedup is available.
- `app/services/movie_sync_service.ts`: default export singleton with `sync(movie: Movie): Promise<MovieChange[]>` (`{ column, before, after }[]`, empty array = nothing changed, nothing written).
- `app/services/tmdb_service.ts`: `TmdbService.movie(tmdbId)` throws `TmdbMovieNotFoundException` (`app/exceptions/tmdb_movie_not_found_exception.ts`, has `tmdbId`) on HTTP 404; every other error (network, timeout, 5xx, 429) is rethrown unchanged. The ky client is created in the constructor with `ky.create({ prefix, headers })`.

## What to build
1. `app/jobs/sync_movie.ts` — job "update one movie", payload `{ movieId: number }` (LOCAL movies.id, not tmdb id), queue `tmdb`.
   - Movie no longer in the DB (deleted between dispatch and execution) → finish without error (log at debug/info).
   - `TmdbMovieNotFoundException` → do NOT retry: log a warning (movie id, tmdb id) and complete normally.
   - Any other error → let it throw so the queue retries ONLY this movie, with a delay that grows at each attempt (exponential backoff; choose sensible values for a nightly batch, e.g. maxRetries ~5, base delay of a few seconds, capped at a few minutes; explain your choice in a short comment).
   - On success, log the changed columns count (and column names) at info, or a debug line when nothing changed.
   - `failed(error)`: definitive failure → log an error with the movie id and the error message.
2. `app/jobs/sync_all_movies.ts` — job "full update", empty payload, queue `tmdb`: select only the ids of all movies and dispatch one SyncMovie per movie (use batch dispatch if the API offers it), log how many were dispatched. It must not call TMDB itself.
3. In `TmdbService`, disable ky's built-in retries (`retry: 0` or equivalent for the installed ky version) with a short comment: retries are the queue's job; otherwise ky's 2 retries multiply with the queue's attempts.
4. Logs via the Adonis logger (`import logger from '@adonisjs/core/services/logger'`), in English, with the movie id in each line. Code comments in English.
5. Do NOT create the `movies:sync` ace command or any schedule: those are steps 4 and 5. Do not touch start/scheduler.ts.

## Verify for real, with the worker running (mandatory)
Back up the DB first (`sqlite3 tmp/db.sqlite3 ".backup <scratchpad>/db_step3_before.sqlite3"`) and restore every touched row at the end. To dispatch jobs, use a temporary harness (e.g. a temporary ace command in `commands/`, or `node ace repl` through stdin) and delete it afterwards. Run the worker with `npm run worker` in the background, capture its output to a file in <scratchpad>, and stop only the processes you started. Check, and report the evidence (log lines, `queue_jobs` rows):
a. Change a movie's title in the DB with sqlite3, dispatch SyncMovie for it → worker log shows the change, title restored.
b. 404: temporarily set one movie's tmdb_id to 999999999, dispatch SyncMovie → one warning, job completed, no retry (one attempt only). Restore the tmdb_id.
c. Deleted movie: dispatch SyncMovie with a movieId that doesn't exist → completes without error.
d. Retries with growing delay + definitive failure: make TMDB unreachable for the worker only, without editing .env (e.g. start the worker with `TMDB_BASE_URL=http://127.0.0.1:9` in its process environment; first check that process env overrides .env in Adonis), dispatch SyncMovie for one movie and show the attempt timestamps growing, then the `failed()` error log. You may temporarily lower maxRetries/delays to keep this short, but revert to the final values and say so. Also show that another movie dispatched at the same time (with a normal worker) is not affected — or explain why the per-job design guarantees it.
e. SyncAllMovies: dispatch it → as many SyncMovie jobs as movies (99) are created in the tmdb queue and processed; count completions/failures.
f. `npm run typecheck` (only pre-existing errors allowed: providers/api_provider.ts and app/controllers/reviews_controller.ts), `npx eslint` on changed files, `npm test`.

## Rules
- NEVER read, print or cat `.env` (or `.env.test`).
- Don't edit migrations, don't hand-edit database/schema.ts, don't touch README.md or AGENTS.md.
- Do NOT commit or push. Leave no temporary file in the repo and no process running.

## Report back
Files created/modified with a one-line role each; the final retry policy (maxRetries, backoff, resulting delays); how a 404 avoids retries; how SyncAllMovies dispatches (single vs batch API used); the evidence for a–f; anything uncertain or not verified.

## Commandes lancées (descriptions)

- Explore project files for queue and services
- Explore project files for queue and services
- List queue package build files
- List queue package build files
- Search queue type definitions for backoff and dispatch APIs
- Search queue type definitions for backoff and dispatch APIs
- Read JobOptions, RetryConfig and BackoffConfig types
- Read JobOptions, RetryConfig and BackoffConfig types
- Find Job class and dispatcher method declarations
- Find Job class and dispatcher method declarations
- Read dedup docs, Job class and adonis exports
- Read dedup docs, Job class and adonis exports
- Read backoff strategy implementation
- Read backoff strategy implementation
- Locate backoff and retry logic in index.js
- Locate backoff and retry logic in index.js
- Read backoff code and retry decision logic
- Read backoff code and retry decision logic
- Read retry decision code
- Read retry decision code
- Inspect logger config, env schema, DB tables
- Inspect logger config, env schema, DB tables
- Check queue config defaults and env precedence
- Check queue config defaults and env precedence
- Read env precedence code and queue:work command
- Read env precedence code and queue:work command
- Read Movie model and schema
- Read Movie model and schema
- Check ky retry option type
- Check ky retry option type
- Read ky retry docs
- Read ky retry docs
- Check max-attempts error message and scripts
- Check max-attempts error message and scripts
- Check batch dispatcher queue resolution and insert
- Check batch dispatcher queue resolution and insert
- Read batch dispatcher run method
- Read batch dispatcher run method
- Run typecheck and eslint on changed files
- Run typecheck and eslint on changed files
- Back up DB and check running processes
- Back up DB and check running processes
- Check for running ace processes and DB state
- Check for running ace processes and DB state
- Create temporary dispatch ace command
- Inspect ace list output and git status
- Inspect ace list output and git status
- Start queue worker with debug logs in background
- Start queue worker with debug logs in background
- Wait for worker start line
- Wait for worker start line
- Test a: title change then SyncMovie
- Test a: title change then SyncMovie
- Test b: 404 movie, no retry
- Test b: 404 movie, no retry
- Restore tmdb_id; test c with missing movie
- Restore tmdb_id; test c with missing movie
- Add queue flag to temporary harness
- Add queue flag to temporary harness
- Start worker with unreachable TMDB on separate queue
- Write job poller script and wait for broken worker
- Start worker with unreachable TMDB on separate queue
- Write job poller script and wait for broken worker
- Poll queue_jobs rows for broken queue in background
- Test d: dispatch failing and normal jobs concurrently
- Poll queue_jobs rows for broken queue in background
- Test d: dispatch failing and normal jobs concurrently
- Wait until definitive failure is logged
- Run test suite
- Run test suite
- Check git status and inertia typecheck
- Check git status and inertia typecheck
- Block until failure log line appears
- Keep waiting for failure log line
- Show broken worker log and attempt transitions
- Compute retry timestamps and final error message
- Check remaining worker and poller processes
- Check remaining worker and poller processes
- Test e: dispatch SyncAllMovies and watch queue
- Test e: dispatch SyncAllMovies and watch queue
- Summarize full-sync worker log
- Summarize full-sync worker log
- Stop check and restore movies table from backup
- Stop check and restore movies table from backup
- Delete harness and verify clean state
- Delete harness and verify clean state

## Rapport rendu par le sous-agent

## Step 3 report: TMDB sync jobs

Both jobs are built and all six checks (a–f) passed with the worker running. Every check used the final retry values; I never lowered them, so there is nothing to revert. Nothing is committed. The temporary harness and `commands/` are deleted, no process is left running, and the movies table is back exactly as it was before.

### Files
- `<repo>/app/jobs/sync_movie.ts` (new): job `SyncMovie`, payload `{ movieId }` (local id), queue `tmdb`. It updates one movie, skips a missing movie or a TMDB 404 without retrying, throws on any other error, and its `failed()` logs the movie id and error.
- `<repo>/app/jobs/sync_all_movies.ts` (new): job `SyncAllMovies`, empty payload, queue `tmdb`, `maxRetries: 2`. It selects only the movie ids, dispatches one `SyncMovie` per movie in a single batch, logs the count, and never calls TMDB.
- `<repo>/app/services/tmdb_service.ts` (modified): adds `retry: 0` to `ky.create`, with a comment. The installed ky is 2.1.0 and its default is 2 retries, which would multiply with the queue's attempts.

### Retry policy
- Settings: `retry: { maxRetries: 5, backoff: exponentialBackoff({ baseDelay: '10s', maxDelay: '5m', multiplier: 2 }) }`. The library adds ±25% jitter by default.
- How the library computes it: the delay is `base * 2^(n-1)`, where `n` is the number of attempts so far plus one.
- Result: up to 6 attempts. Retries come after about 10s, 20s, 40s, 80s and 160s (each ±25%), about 5 minutes in total. The reasoning is in a code comment: a nightly batch can wait out a short outage or rate limit, and the next night runs again anyway.
- Precedence: job options beat the queue settings, which beat the global settings, so `config/queue.ts` is unchanged.
- Message in `failed()`: after the last retry the library wraps the original error in `E_JOB_MAX_ATTEMPTS_REACHED`, whose own message is generic. `failed()` therefore also logs the original error's message (taken from `error.cause`).

### How a 404 avoids retries
`execute()` catches `TmdbMovieNotFoundException`, logs a warning with the movie id and tmdb id, and returns normally. The queue sees a completed job, so it never retries it. Every other error is rethrown and goes through the backoff.

### How SyncAllMovies dispatches
`Movie.query().select('id')`, then a single `SyncMovie.dispatchMany(payloads).run()`. With the database driver this is a batch insert, wrapped in a transaction when it spans several chunks. The queue comes from `SyncMovie.options`.

Deduplication exists (`.dedup({ id, ttl })`), but only on single `dispatch`, not on `dispatchMany`. I didn't use it; it may matter in step 4/5 to stop two full syncs from overlapping.

### Evidence
The worker ran with `npm run worker` and `LOG_LEVEL=debug` in its process environment. Logs are in `<scratchpad>/`: `worker_step3.log`, `worker_step3_e.log`, `worker_broken.log` and `poll_jobs.log`.

- **a. Title change:** movie 5's title was set to "Titre modifie pour test", then the job was dispatched.
  - The `queue_jobs` row was `tmdb|pending|SyncMovie|{"movieId":5}`.
  - The log showed `movieId:5, columns:["title"], "movie 5 synced, 1 column(s) changed: title"`.
  - The title was back to "L'Odyssée" and the `queue_jobs` row was removed once completed (the library's default).
- **b. TMDB 404:** movie 6's tmdb_id was set to 999999999.
  - Exactly one warning: `"movie 6 not found at TMDB (tmdb id 999999999), sync skipped"`.
  - No further line 15s later, which is longer than the first retry delay could be (at most 12.5s), and 0 rows left in `queue_jobs`. tmdb_id was restored to 969681.
- **c. Deleted movie:** movieId 100000 logged `"movie 100000 no longer exists, sync skipped"` at info level. No error, 0 rows left.
- **d. Retries, then definitive failure:**
  - **Env override:** Adonis env validation reads `process.env[key] || values[key]`, and the `.env` loader never overwrites an existing `process.env` key, so the process environment wins. The failing URL in the error, `GET http://127.0.0.1:9/movie/1481600`, confirms it.
  - **Setup:** a second worker ran with `TMDB_BASE_URL=http://127.0.0.1:9` on its own queue (`--queue=tmdb_broken`). The harness sent movie 7 there with `toQueue`, while movie 8 (title edited) went to `tmdb` at the same moment.
  - **Attempts:** `queue_jobs` polled every 0.5s (times are UTC):

    | Attempt | Ran at | Next retry at | Delay |
    |---|---|---|---|
    | 1 | 13:44:24 | 13:44:34.5 | ~10s |
    | 2 | 13:44:34.5 | 13:44:50.2 | ~16s |
    | 3 | 13:44:50.3 | 13:45:30.3 | ~40s |
    | 4 | 13:45:30.4 | 13:46:36.1 | ~66s |
    | 5 | 13:46:36.2 | 13:48:39.2 | ~123s |

    The 6th attempt ran around 13:48:39, then this error line was logged:

    `13:48:41.120 [error] movie 7 sync failed for good: The job "SyncMovie" has reached the maximum number of retry attempts (Request failed due to a network error: GET http://127.0.0.1:9/movie/1481600?language=fr-FR)`

    The failed row was then removed, which is the library's default.
  - **Other movie unaffected:** during movie 7's first retry wait, the normal worker logged `"movie 8 synced, 2 column(s) changed: title, vote_count"`.
  - **Why the design guarantees it:** each movie is its own job with its own attempt count and retry time. A job waiting for its retry is parked as `delayed` and does not hold a worker slot (concurrency 5), so other movies keep going.
  - **Nuance:** Node's fetch blocks port 9 itself ("bad port") instead of attempting a connection. ky still reports it as a network error, so it goes through the same retry path.
- **e. SyncAllMovies:**
  - The log showed `"dispatched 99 SyncMovie job(s)"`.
  - The first poll after dispatch found 96 SyncMovie rows in the `tmdb` queue (5 active, 91 pending); 3 had already finished.
  - The worker logged one line for each of the 99 distinct movie ids: 46 synced (mostly vote_average/vote_count), 53 already up to date. No warnings, no failures, about 1.1s in total. 0 rows were left.
- **f. Checks:**
  - `npm run typecheck` shows only the two expected errors (providers/api_provider.ts, app/controllers/reviews_controller.ts).
  - The script stops after that first `tsc`. Running the second one (`tsc --project inertia/tsconfig.json`) separately also reports `adonisrc.ts(79,26): start/scheduler.ts is not a module`. That file was not touched, and it is presumably step 5's empty scheduler file.
  - `npx eslint` on the three changed files is clean, and `npm test` passed 2/2.

### Cleanup
- The DB backup is at `<scratchpad>/db_step3_before.sqlite3`. The movies table was restored from it in one transaction (48 rows differed after the syncs).
- Afterwards: 0 rows differ from the backup for movies and users, `queue_jobs` and `queue_schedules` are empty, and the four test rows show their original title and tmdb_id.
- The temporary `commands/tmp_dispatch.ts` and the `commands/` folder are deleted. The three worker/poller processes I started are stopped, and no `queue:work` process remains.
- `git status` shows only `M app/services/tmdb_service.ts` and `?? app/jobs/`.

### Not verified
- The real 5xx, 429 and timeout paths: only a network error was tested. They should behave the same, since they are rethrown too.
- That `retry: 0` stops ky's own retries: I didn't count requests per attempt, so this relies on ky's documented option.
- Isolation inside a single queue: I showed it across two queues and explained why it also holds within one.
- What `SyncAllMovies` does when it is retried.
- Whether the debug line "already up to date" will show: it depends on `LOG_LEVEL` in `.env`, which I didn't read. I forced debug for the tests.
