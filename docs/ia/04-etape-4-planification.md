# Étape 4 : planification à 3h

Sous-agent lancé par l'agent principal. Début 13:50 UTC, fin 13:53 UTC, 44 commandes shell.

## Prompt envoyé au sous-agent

You are working in the AdonisJS 7 project at <repo> (TypeScript, ESM, Lucid on SQLite tmp/db.sqlite3 in WAL mode). Read <repo>/AGENTS.md first and follow it. This is step 4 of a school assignment: schedule the full catalogue sync.

## Already in place (don't re-derive)
- `@adonisjs/queue` 0.7.0 on `@boringnode/queue` 0.9.1, database driver, tables `queue_jobs` and `queue_schedules`. `config/queue.ts` declares queue `tmdb`. `npm run worker` = `node ace queue:work --all-queues`.
- `start/scheduler.ts` exists but contains only comments. It is a preload file registered in adonisrc.ts for environment `['web']` only, so the HTTP server (`npm run dev` / `node bin/server.js`) registers schedules at boot; the worker is what claims due schedules and dispatches their job (Worker calls `adapter.claimDueSchedule()`; schedules are written with `adapter.upsertSchedule(config)`, an upsert on the schedule id). Because the file has no import/export, `tsc --project inertia/tsconfig.json` currently reports "start/scheduler.ts is not a module"; writing real code in it should fix that, check it.
- Job `SyncAllMovies` in `app/jobs/sync_all_movies.ts` (empty payload `{}`, queue `tmdb`) fans out one `SyncMovie` per movie. Do not modify the jobs (they are uncommitted work from step 3; leave them as they are).
- Package stub example: `SendWeeklyReport.schedule({ userId: 1 }).cron('0 9 * * MON').run()`. Check the schedule builder API in node_modules/@boringnode/queue/build/*.d.ts (and @adonisjs/queue) for: setting a stable schedule id, timezone, cron vs every, and the `Schedule` class (find/list/pause/trigger...). Also look at the ace commands `queue:scheduler:list`, `queue:scheduler:remove`, `queue:scheduler:clear`.

## Goal / success criteria (from the assignment)
- The full update (`SyncAllMovies`) runs every night at 3:00 Europe/Paris time, using @adonisjs/queue scheduling (no system cron, no node-cron, no setInterval).
- The schedule is defined in code (start/scheduler.ts) and versioned with it.
- Restarting the server does NOT duplicate it (stable id + upsert; prove it).
- It has been verified that it actually fires, WITHOUT waiting for 3 a.m.

Write the schedule in start/scheduler.ts with a stable explicit id (e.g. 'sync-all-movies'), cron `0 3 * * *` and timezone `Europe/Paris`, plus a short English comment explaining why the timezone is explicit (server may run in UTC; 3:00 Paris is 2:00 UTC in winter, 1:00 UTC in summer) and who registers vs who executes. Leave room for future schedules (an upcoming-movies import before 3:00 and release alerts at 8:00 will be added in later steps; don't add them now).

## Verify for real (mandatory)
Back up the DB first (`sqlite3 tmp/db.sqlite3 ".backup <scratchpad>/db_step4_before.sqlite3"`). Stop only processes you start; log their output under <scratchpad>.
a. Start the HTTP server (`node ace serve` or `npm run dev`, port 3333), wait until it answers, stop it, start it again, stop it: `queue_schedules` must contain exactly ONE row for the schedule; show the row (id, cron, timezone, next run) and `node ace queue:scheduler:list` output. Show that next run is 03:00 Paris time expressed correctly (convert to UTC and say which).
b. Prove it fires without waiting: with the worker running (`npm run worker`), make the schedule due now (e.g. update its next-run column in queue_schedules to a past timestamp with sqlite3, in the format the adapter uses, or use a trigger API if the Schedule class has one) and show that the worker dispatches SyncAllMovies, which dispatches the SyncMovie jobs (log lines + counts), and that the next run moves to the following 03:00 Paris. Explain which method you used and why it is legitimate.
c. Confirm the worker alone (without the HTTP server running) still executes a due schedule (it's already in the DB), and say so in the report — this is the "who registers / who executes" point.
d. `npm run typecheck` (both tsc passes; the only pre-existing errors allowed are providers/api_provider.ts and app/controllers/reviews_controller.ts; the "not a module" error must be gone), `npx eslint start/scheduler.ts`, `npm test`.
At the end restore the movies table from the backup if the sync changed rows (or report that the sync legitimately updated them — either is fine, say which), leave the single schedule row in queue_schedules (that is the normal state after the server has booted), and leave queue_jobs empty.

## Rules
- You may read .env if needed but never print its secrets and never commit it.
- Don't edit migrations, don't hand-edit database/schema.ts, don't touch README.md or AGENTS.md, don't modify app/jobs/*.
- Do NOT commit or push. No temporary files left in the repo, no process left running.

## Report back
Files modified with role; the exact schedule code; the builder methods used and where you confirmed them in the library; evidence for a–d (rows, logs, timestamps with time zones); anything uncertain or not verified.

## Commandes lancées (descriptions)

- Read scheduler, rc, queue config, jobs
- Read scheduler, rc, queue config, jobs
- Inspect boringnode queue schedule builder types
- Find Schedule class API
- Read knex adapter schedule methods
- Inspect adonisjs queue exports and commands
- Read scheduler ace commands
- Read scheduler stub, provider, builder run
- Read builder run and worker schedule claiming
- Find debug log namespace
- Inspect DB state and running processes
- Inspect DB state and running processes
- Check port 3333, node processes, time
- Check port 3333, node processes, time
- Back up the SQLite database
- Back up the SQLite database
- Run eslint and typecheck
- Run eslint and typecheck
- Run the inertia tsc pass separately
- Run the inertia tsc pass separately
- Boot HTTP server once, stop it, inspect schedules
- Mark row, reboot server, check single upserted row
- Mark row, reboot server, check single upserted row
- List schedules and check cron timezone conversion
- List schedules and check cron timezone conversion
- Check worker schedule polling and SyncMovie job
- Snapshot movies and start the worker alone
- Snapshot movies and start the worker alone
- Make schedule due and poll queue tables
- Make schedule due and poll queue tables
- Inspect queue_jobs and worker log
- Inspect queue_jobs and worker log
- Count job executions and inspect odd log lines
- Count job executions and inspect odd log lines
- Stop my worker and check final state
- Stop my worker and check final state
- Third boot after a run; compare movies to backup
- Third boot after a run; compare movies to backup
- Run test suite
- Run test suite
- Final repo, DB, and process checks
- Final repo, DB, and process checks
- Inspect unexpected README change
- Inspect unexpected README change

## Rapport rendu par le sous-agent

## Step 4 report: nightly `SyncAllMovies` schedule

The full catalogue sync is now scheduled every night at 03:00 Paris time. All four checks passed: there is one row after several restarts, it fires when made due, the worker runs it alone, and typecheck, lint and tests pass. Nothing was committed.

### Files
- **Modified:** `<repo>/start/scheduler.ts`. It replaces the comment-only stub with the schedule definition.
- **Not touched:** `app/jobs/*`, migrations, `database/schema.ts`, `AGENTS.md`.
- **`README.md` shows as modified, but not by me.** Its mtime is 14:52:09, during my run. The diff adds French "Étape 3" notes, which look like the user's own writing. I left it alone.

Exact code, after a header comment (in English) that explains:
- the web-only preload upserts the schedule, keyed on its stable id;
- the worker never reads this file and runs due rows even with the HTTP server down;
- the timezone is explicit because the default is UTC: 03:00 Paris is 02:00 UTC in winter (CET) and 01:00 UTC in summer (CEST).
```ts
import SyncAllMovies from '#jobs/sync_all_movies'

const TIMEZONE = 'Europe/Paris'

// Full catalogue update, every night at 03:00 Paris time.
await SyncAllMovies.schedule({}).id('sync-all-movies').cron('0 3 * * *').timezone(TIMEZONE).run()
```
Later schedules (upcoming movies before 03:00, alerts at 08:00) can be added below and reuse `TIMEZONE`.

### Builder methods, confirmed in the library
- **Builder API:** `ScheduleBuilder` in `node_modules/@boringnode/queue/build/job-wt39f0H_.d.ts` (around lines 1529-1586) has `id()`, `cron()`, `every()`, `timezone()` (default `'UTC'`), `from/to/between/limit/with` and `run()`. It is also awaitable.
- **What `run()` does:** in `build/chunk-K2WETIQX.js` (around line 1447) it validates the cron with that timezone, uses `id ?? jobName` as the id, and calls `adapter.upsertSchedule()`.
- **Upsert:** `KnexAdapter.upsertSchedule` in `build/src/drivers/knex_adapter.js` (around line 1007) does `insert ... onConflict('id').merge(...)`. It keeps `status`, `run_count`, `last_run_at` and `created_at`. It keeps `next_run_at` unless the timing columns change.
- **Claiming:** `claimDueSchedule` (around line 1080) picks active rows with `next_run_at <= Date.now()`, stored as epoch ms. It computes the next run with cron-parser in the row's timezone.
- **`Schedule` class** (`build/index.d.ts` around line 391): `find`, `list`, `pause`, `resume`, `delete` and `trigger`.
- **Ace commands:** `queue:scheduler:list|remove|clear` in `@adonisjs/queue/build/commands/` are thin wrappers over `Schedule.list/find/delete`.

### a. No duplicate on restart
- **Backup:** DB saved first to `<scratchpad>/db_step4_before.sqlite3`. `queue_schedules` and `queue_jobs` were empty at that point.
- **How I booted it:** `node ace serve` with a script that waits for HTTP 200 on port 3333, stops the server and checks the port is free. The script is `<scratchpad>/boot_once.sh`. Logs are `<scratchpad>/serve_1.log`, `<scratchpad>/serve_2.log` and `<scratchpad>/serve_3.log`.
- **Boot 1:** created `sync-all-movies|active|SyncAllMovies|{}|0 3 * * *|Europe/Paris|run_count 0|next_run_at 1797300000000|created_at 1797256288284`.
- **Proving boot 2 really wrote:** before it, I changed the row's payload by hand to `{"marker":"before-boot-2"}`. After boot 2:
  - still 1 row;
  - payload back to `{}`, so the upsert ran on the same row;
  - `created_at` and `next_run_at` unchanged.
- **Boot 3, after the run in b:** still 1 row, and `run_count=1` and `last_run_at` were kept.
- **Next run:** `next_run_at = 1797300000000` is 2026-12-15T02:00:00Z, which is 03:00 Paris on 15 Dec (winter, CET = UTC+1).
- **Summer check** (cron-parser run with `TZ=UTC`): from 2027-07-01 the next run is 2027-07-02T01:00:00Z, which is 03:00 Paris (CEST). With the default UTC timezone it would have been 03:00Z, i.e. 04:00 or 05:00 Paris.
- **`node ace queue:scheduler:list`:**
  `sync-all-movies | SyncAllMovies | 0 3 * * * | active | 0 | 2026-12-15T02:00:00.000Z | Never`

### b. It fires without waiting for 03:00
- **Setup:** HTTP server stopped. Worker started with `NODE_DEBUG=boringnode:queue npm run worker`; log is `<scratchpad>/worker_step4.log`. It sat idle because nothing was due.
- **What I changed:** `UPDATE queue_schedules SET next_run_at=1797256262000` (now minus 60 s, 2026-12-14T13:51:02Z), in the adapter's epoch-ms format.
- **Why this is legitimate:** it only moves the due date. The real path then runs end to end: the worker's `claimDueSchedule()` picks the row, dispatches the job and computes the next run in Europe/Paris. That is exactly what happens at 03:00.
- **Why not `Schedule.trigger()`:** it dispatches directly and never goes through the worker's claim, so it would not have tested the scheduling.
- **Worker log:**
  ```
  dispatching scheduled job SyncAllMovies (schedule: sync-all-movies, runCount: 1)
  dispatching job SyncAllMovies with id ba57b895-... using payload {}
  executing job ba57b895-... (SyncAllMovies)
  {"level":30,...,"count":99,"msg":"dispatched 99 SyncMovie job(s)"}
  ```
- **Counts:** 1 SyncAllMovies execution, 99 SyncMovie executions, 100 successes, 0 failures or retries.
- **Schedule row after the run** (the first claim was seen within about 2 s):
  - `run_count` = 1;
  - `last_run_at` = 1797256324178 (2026-12-14T13:52:04Z);
  - `next_run_at` back to 1797300000000 (2026-12-15T02:00Z = 03:00 Paris).
- `queue_jobs` ended at 0 rows.

### c. The worker alone executes a due schedule
The run in b happened with no HTTP server running: I checked port 3333 was free before and during it. The schedule row was already in the DB from the boots in a. So the server registers the schedule and the worker alone executes it.

### d. Checks
- **`npx eslint start/scheduler.ts`:** clean.
- **Typecheck:** the root `tsc` and `tsc --project inertia/tsconfig.json` each report only the two allowed errors (`app/controllers/reviews_controller.ts` TS6133 and `providers/api_provider.ts` TS2322). "start/scheduler.ts is not a module" no longer appears. `npm run typecheck` chains the two with `&&`, so the first failure stops it; I ran the inertia pass on its own.
- **`npm test`:** 2 passed.

### Final state
- **Movies:** the `movies` table is byte-identical to the backup (every SyncMovie found nothing to change), so no restore was needed.
- **Queue tables:** `queue_schedules` has the single `sync-all-movies` row (`run_count=1`, next run 2026-12-15T02:00Z). `queue_jobs` is empty.
- **Processes:** all the ones I started are stopped, port 3333 is free, and no project node processes remain.
- **Repo:** no temporary files left in it.

### Not verified or uncertain
- I did not wait for a real 03:00 run, and did not boot with the process timezone set to UTC. The UTC behaviour is shown only with cron-parser and the stored epoch value.
- I did not see the "not a module" error before my change myself; I only saw that it is gone now.
- I did not run the full-project `npm run lint`.
- I did not test the server and worker running at the same time with the schedule due.
- `.env` was not read.
