# Étapes 9 et 10 : alertes de sortie + notify:movie-releases

Sous-agent lancé par l'agent principal. Début 14:21 UTC, fin 14:27 UTC, 65 commandes shell.

## Prompt envoyé au sous-agent

You are working in the AdonisJS 7 project at <repo> (TypeScript, ESM, Lucid on SQLite tmp/db.sqlite3 in WAL mode with foreign_keys ON, @adonisjs/queue 0.7.0 database driver, @adonisjs/mail SMTP to MailDev). Read <repo>/AGENTS.md first and follow it. These are steps 9 and 10 of a school assignment: day-of-release email alerts and the `notify:movie-releases` command.

## Already in place (read these, don't re-derive)
- `movie_follows` table / `app/models/movie_follow.ts`: id, user_id, movie_id (FK cascade), `alert_sent_at` (nullable, unused so far — this is "alert already sent"), unique (user_id, movie_id). Relations belongsTo user/movie; `User.movieFollows`, `Movie.follows`.
- `app/services/movie_follow_service.ts`, `app/controllers/movie_follows_controller.ts` (follow/unfollow, step 8).
- Confirmation email (step 8): `app/jobs/send_follow_confirmation.ts` (queue `mails`, payload `{ followId }`, re-reads the follow, skips if gone, retry 5 + exponential backoff, `failed()` logs cause) and `app/mails/movie_follow_confirmation.ts` + `resources/views/emails/movie_follow_confirmation_html.edge`. Copy their patterns.
- Release rule: `app/models/movie.ts` (`isUpcomingRelease`, scopes `upcoming`/`released`, getter `isUpcoming`), `todayInParis()` in `app/utils/dates.ts`. Release dates are French theatrical dates.
- Queues: `config/queue.ts` declares `tmdb` and `mails`; `npm run worker` listens to all. Scheduler: `start/scheduler.ts` with `TIMEZONE = 'Europe/Paris'`, schedules `import-upcoming-movies` (02:30) and `sync-all-movies` (03:00), always `.id(...)` + `.timezone(TIMEZONE)`. Dedup exists in @boringnode/queue (`.dedup({ id, ttl })`) on SINGLE `dispatch` only, not `dispatchMany` — check its exact semantics in node_modules/@boringnode/queue/build/*.d.ts (what happens while a job with that dedup id is pending/active/completed).
- Command style: commands/movies_sync.ts, commands/movies_upcoming.ts (French messages, `this.exitCode = 1` on error, `startApp: true`).
- MailDev 3: SMTP :1025, REST API list at GET http://localhost:1080/api/email (and DELETE /api/email/all to clear).

## Step 9 spec
Every morning at 08:00 Paris time, users whose followed movie is released TODAY receive an email.
- Triggered by @adonisjs/queue scheduling (start/scheduler.ts, id e.g. 'send-release-alerts', cron '0 8 * * *', TIMEZONE), never by an HTTP request. 08:00 is after the 03:00 sync, so dates are fresh.
- Email jobs go to the `mails` queue.
- A scheduled job (e.g. `DispatchReleaseAlerts`) enqueues ONE job PER EMAIL (e.g. `SendReleaseAlert({ followId })`); a failed email is retried without resending the others.
- A user NEVER receives the same alert twice, even if the sending is launched several times in the day (scheduled run + manual command, or the command twice in a row while jobs are still pending). Design: (1) only follows with `alert_sent_at IS NULL`; (2) one dispatch per follow with a dedup id derived from the follow id so a second launch does not enqueue a second job while one is pending/active; (3) the send job re-reads the follow and skips if `alert_sent_at` is already set or the follow is gone; (4) it sets `alert_sent_at` only AFTER the mail was sent successfully. Think about two jobs for the same follow running concurrently and make it impossible or harmless; explain in a comment.
- A definitively failed email is NOT marked as sent (alert_sent_at stays null).
- If a run was missed (worker stopped), late alerts go out at the next run: select movies with `release_date <= today Paris` (not `= today`) and alert_sent_at null. Movies can only be followed while upcoming, so old releases are only there because a run was missed; still, decide whether to cap how late (e.g. not more than N days) and justify.
- French email: subject like « Sortie aujourd'hui : <titre> », body with title, release date in words, link to the movie page (APP_URL), like the confirmation mail.
- Put the selection query ("alerts due today") in ONE place (e.g. a `release_alert_service.ts` or a model scope) shared by the job and the command's --dry-run.

## Step 10 spec: `node ace notify:movie-releases`
| `node ace notify:movie-releases` | Launches today's alert sending now, through the queue. |
| `node ace notify:movie-releases --dry-run` | Lists the alerts to send (movie → email) without sending anything. |
- Without option, the command goes through THE SAME JOB as the schedule (dispatch `DispatchReleaseAlerts`): same retries, same duplicate protection.
- Running it twice in a row does not send the emails twice.
- If there is nothing to send, it says so clearly (both modes; for the non-dry-run mode, check before dispatching and print a clear message, still exit 0).

## Verify (mandatory) — this is the assignment's own check
Back up first: `sqlite3 tmp/db.sqlite3 ".backup <scratchpad>/db_step9_before.sqlite3"`. Start `npx maildev` and `npm run worker` in the background (logs under <scratchpad>), clear MailDev (DELETE /api/email/all). Stop only what you start.
1. Make peter and ben follow the same upcoming movie (insert rows with sqlite3 or via the service), set that movie's release_date to today (Paris) with sqlite3 (remember the original value).
2. `node ace notify:movie-releases --dry-run` → lists 2 alerts (movie → email), nothing sent (MailDev empty, no job).
3. `node ace notify:movie-releases` TWICE in a row immediately, with the worker running → MailDev must contain exactly TWO release emails, not four. Show the API output (subjects + recipients) and the alert_sent_at values.
4. Run it a third time → "nothing to send" message.
5. Failure path: reset alert_sent_at to null for one follow, stop MailDev, run the command; with temporarily lowered retries/backoff (revert after and say so) show `failed()` logs and alert_sent_at still NULL; restart MailDev, run again → that one email is delivered once.
6. Missed run: set another follow's movie release_date to yesterday with alert_sent_at null → it is picked up by --dry-run and sent.
7. Schedule: boot the HTTP server once (`node ace serve`, wait for 200 on :3333, stop it) → `node ace queue:scheduler:list` shows 'send-release-alerts' (next run 07:00 UTC in winter = 08:00 Paris) plus the two others, one row each. Make it due (next_run_at in the past, epoch ms) with the worker running and show it dispatches the job.
8. `npm run typecheck`, `npx tsc --noEmit -p inertia/tsconfig.json` (only pre-existing errors: providers/api_provider.ts, app/controllers/reviews_controller.ts), `npx eslint` on changed files, `npm test` (add tests where cheap: selection query, job skip when already sent, no mark on failure — fake mail/queue like tests/functional/movie_follow.spec.ts does).
At the end restore every release_date you changed, delete the follows you created for the test except peter's existing follow on movie 2 (keep its alert_sent_at NULL), leave queue_jobs empty, keep the schedule rows.

## Rules
- You may read .env if needed, never print secrets, never commit it.
- New migration only if needed (shouldn't be); never edit existing migrations or hand-edit schema.ts. Don't touch README.md, AGENTS.md, docs/.
- Do NOT commit or push. No temp files in the repo; no process left running.

## Report back
Files created/modified with role; the selection query; the duplicate-protection design and why two launches can't send twice (incl. concurrent jobs); failure handling; the late-alert rule; the schedule code; command signature and messages; evidence for 1–8 (MailDev output, alert_sent_at values, logs); anything uncertain or not verified.

## Commandes lancées (descriptions)

- Read AGENTS.md and existing step 8 files
- Read models, scheduler, queue config, commands
- Read AGENTS.md and existing step 8 files
- Read models, scheduler, queue config, commands
- Read tests, user model, sync_all job, schema
- Read tests, user model, sync_all job, schema
- Inspect boringnode queue dedup API
- Read dedup docs in type definitions
- Find knex adapter dedup implementation
- Search for dedup_id in build
- Grep dedup and retention logic in knex adapter
- Read completeJob, failJob and dedup push
- Read JobOptions and stalled recovery docs
- Inspect queue tables, follows and users in DB
- Inspect queue tables, follows and users in DB
- Look at movie release dates and mail config
- Look at movie release dates and mail config
- Check adonis queue wrapper and fake adapter dedup support
- Read fake adapter API
- Read adonisrc and gitignore
- Read adonisrc and gitignore
- Check retention options and fake pushOn
- Await the query in due()
- Await the query in due()
- Add schedule and typecheck
- Add schedule and typecheck
- Typecheck and run functional tests
- Typecheck and run functional tests
- Back up DB and check ports in use
- Back up DB and check ports in use
- Start MailDev and worker, clear MailDev
- Start MailDev and worker, clear MailDev
- Create test follows and set release date to today
- Create test follows and set release date to today
- Step 2: dry run lists alerts, nothing sent
- Step 2: dry run lists alerts, nothing sent
- Step 3: run command twice, check emails
- Step 3: run command twice, check emails
- Show email body and step 4 third run
- Show email body and step 4 third run
- Show process tree of MailDev and worker
- Step 5: stop MailDev, lower retries, run command
- Step 5: stop MailDev, lower retries, run command
- Revert retries and improve failure cause log
- Revert retries and improve failure cause log
- Re-run failure path with improved cause log, then revert
- Re-run failure path with improved cause log, then revert
- Restart MailDev and worker, resend the failed alert
- Restart MailDev and worker, resend the failed alert
- Step 6: missed-run alert picked up and sent
- Step 6: missed-run alert picked up and sent
- Step 7: boot server once and list schedules
- Step 7: boot server once and list schedules
- Make schedule due and check it dispatches
- Make schedule due and check it dispatches
- Stop processes and restore test data
- Stop processes and restore test data
- Run typecheck and lint on changed files
- Run typecheck and lint on changed files
- Fix lint issues and recheck
- Fix lint issues and recheck
- Format edge template and run full tests
- Format edge template and run full tests
- Confirm final DB state, git status, no processes
- Confirm final DB state, git status, no processes

## Rapport rendu par le sous-agent

Steps 9 and 10 are implemented and checks 1 to 8 all passed against the real worker and MailDev. Two launches in a row sent exactly 2 emails, not 4. A third launch printed the "nothing to send" message. Nothing was committed.

## Files
**New**
- `<repo>/app/services/release_alert_service.ts`: the one selection query (`dueQuery`, `due`, `findDue`). It also holds `markSent`, the `MAX_DAYS_LATE = 7` constant and `releaseAlertDedupId(followId)`, which returns `follow-<id>`.
- `<repo>/app/jobs/dispatch_release_alerts.ts`: `DispatchReleaseAlerts`, queue `mails`, `maxRetries: 2`. It sends nothing itself: it makes one single `dispatch().dedup(...)` per due follow and logs how many were added and how many skipped.
- `<repo>/app/jobs/send_release_alert.ts`: `SendReleaseAlert({ followId })`, queue `mails`. It has 8 retries with exponential backoff (30s to 30m, about 1h30 of outage covered) and `removeOnComplete/removeOnFail: true`. `failed()` logs the cause. The header comment explains the duplicate protection.
- `<repo>/app/mails/movie_release_alert.ts` and `<repo>/resources/views/emails/movie_release_alert_html.edge`: the French email, with an HTML and a text body.
  - Subject is « Sortie aujourd'hui : <titre> », or « Déjà en salle : <titre> » when the alert goes out late.
  - The body has the title, the release date in words (`frenchDateInWords`) and an APP_URL link to `/movies/<id>`.
- `<repo>/commands/notify_movie_releases.ts`: the `notify:movie-releases` command.
- `<repo>/tests/functional/release_alert.spec.ts`: 5 tests:
  - the selection window, including the 7-day cap, a NULL date and an already-sent follow;
  - the dispatch job queues one deduplicated job per alert on `mails`;
  - the email is sent once, then skipped;
  - the late-alert subject;
  - a failed SMTP send leaves `alert_sent_at` NULL.

**Modified:** `<repo>/start/scheduler.ts` (new import and schedule). There is no migration, and `schema.ts`, `README.md`, `AGENTS.md` and `docs/` were not touched.

## Selection query (`ReleaseAlertService.dueQuery(today = todayInParis())`)
```ts
MovieFollow.query()
  .whereNull('alertSentAt')
  .whereHas('movie', (q) => {
    q.withScopes((s) => s.released(today)).where('releaseDate', '>=', oldest) // oldest = today - 7 days
  })
  .preload('user').preload('movie').orderBy('movieId').orderBy('id')
```
It reuses `Movie.released` (release_date not null and <= today in Paris). The dispatch job, the send job (`findDue(followId)`) and the command (both modes) all use it.

## Duplicate protection
1. Only follows with `alert_sent_at IS NULL` are selected.
2. Each follow is dispatched with `.dedup({ id: 'follow-<id>' })`, without a TTL. In @boringnode/queue 0.9.1 the knex adapter enforces this with a unique index on `(queue, dedup_id)` in `queue_jobs`. One job row owns the dedup id, whatever its status (pending, delayed between retries, active), until the row is deleted, so a second dispatch returns `skipped`.
   - The rows are deleted on completion and on final failure; I set both options explicitly. A kept failed row would block that follow forever.
   - This only works with single `dispatch`: `dispatchMany` throws on dedup.
3. The send job re-reads the follow through `findDue` and skips it (with a logged reason) if the follow is gone, the alert was already sent, or the movie is no longer due. This covers a launch that read the follows just before a previous job finished: its new job is added but finds `alert_sent_at` set.
4. `alert_sent_at` is set only after `mail.send` returns. That happens inside `execute()`, so before the job row and its dedup id are deleted. By the time a new job for that follow can exist, the follow is already marked.

Two jobs for the same follow cannot run side by side because of the unique index. Leases are renewed by heartbeat, so the only way a job re-runs while its first run may already have sent is stalled-job recovery after a worker crash. That leaves the usual at-least-once limit: if the worker dies between the SMTP "OK" and the update, the email is sent once more.

`markSent` logs a failed update instead of throwing, so the queue does not resend straight away. The trade-off is a possible resend at the next morning's run.

## Failure handling
After the last retry, `failed()` logs the error and the follow stays NULL. The next 08:00 run (or the command) tries again, as long as the release is within the 7-day cap.

## Late-alert rule
Alerts are due when `release_date <= today` (Paris) and at most 7 days old. A week covers a long weekend or a few days of outage, and the movie is still in theaters. Beyond that the email is noise, and the cap stops an old backlog (a restored database, or a date moved far back by TMDB) from turning into a mass mailing. Such follows just stay NULL.

## Schedule
```ts
await DispatchReleaseAlerts.schedule({})
  .id('send-release-alerts')
  .cron('0 8 * * *')
  .timezone(TIMEZONE)
  .run()
```

## Command
`node ace notify:movie-releases [--dry-run]`, with `startApp: true`. The "nothing to send" check runs first in both modes.
- **Nothing to send:** `[ info ] Aucune alerte de sortie à envoyer (aujourd’hui : 14 décembre 2026).` Exit 0.
- **`--dry-run`:** `N alerte(s) de sortie à envoyer (aujourd’hui : …). Simulation : rien n’est envoyé ni mis en file.`, then a table with columns Film, Sortie and Email. A late release is marked « (en retard) ».
- **Without option:** `N alerte(s) de sortie à envoyer : envoi mis en file (queue mails, job DispatchReleaseAlerts <id>). Le worker crée un job d’envoi par email ; une alerte déjà en file ou déjà envoyée n’est pas renvoyée.`
- **On error:** a French error message and `exitCode = 1`.

## Evidence
The backup is at `<scratchpad>/db_step9_before.sqlite3`. I started MailDev and `npm run worker` myself and cleared MailDev first.

1. **Setup:** I inserted follows 5 (peter) and 6 (ben) on movie 10 "Dune : Troisième partie" and changed its release_date from 2026-12-16 to 2026-12-14.
2. **Dry run:** it listed 2 rows (Dune → peter.parker@gmail.com, Dune → ben.parker@gmail.com). MailDev showed `[]` and `queue_jobs` had 0 rows.
3. **Two launches in a row:**
   - Both runs printed the success message; `queue_jobs` then held 2 pending `DispatchReleaseAlerts` rows.
   - Worker log: `dispatched 2 SendReleaseAlert job(s), 0 already queued`, then `dispatched 0 SendReleaseAlert job(s), 2 already queued`, then "release alert sent" for follows 5 and 6.
   - MailDev held **2 emails**, both « Sortie aujourd'hui : Dune : Troisième partie », one to peter.parker@gmail.com and one to ben.parker@gmail.com.
   - `alert_sent_at` was `2026-12-14 14:24:56` for both.
4. **Third launch:** « Aucune alerte de sortie à envoyer » in both modes, exit 0.
5. **Failure path:**
   - I reset follow 6 to NULL, stopped MailDev, and temporarily set retries to 2 with a 1s–2s backoff.
   - Log: `release alert for follow 6 failed for good, not marked as sent: The job "SendReleaseAlert" has reached the maximum number of retry attempts (ESOCKET)`. The stack shows `AggregateError [ECONNREFUSED]`. Follow 6 stayed NULL.
   - **I reverted the retries to 8 with a 30s–30m backoff** and checked the file.
   - With MailDev restarted, I ran the command twice. The log shows 1 added, then "0 … 1 already queued", and MailDev held exactly 1 email (Dune → ben). Follow 6 was set to `14:26:10`.
6. **Missed run:** I added follow 7 (ben on movie 56 "Batman: Knightfall Part 2: Knightquest") and set its date to 2026-12-13, the day before.
   - The dry run listed it as « 13 décembre 2026 (en retard) ».
   - It was sent as « Déjà en salle : Batman… » with the body "est sorti en salle le 13 décembre 2026". Follow 7 was set.
7. **Schedule:**
   - `node ace serve` returned HTTP 200 on :3333; I then stopped it.
   - `queue:scheduler:list` showed three rows, one each: sync-all-movies, import-upcoming-movies, and `send-release-alerts | DispatchReleaseAlerts | 0 8 * * * | active | 0 | 2026-12-15T07:00:00.000Z | Never`. 07:00 UTC is 08:00 Paris in winter.
   - I reset follow 7 to NULL and set `next_run_at` to now minus 60 s with the worker running. The worker dispatched the job (`dispatched 1 SendReleaseAlert job(s)`) and sent the alert. run_count went to 1, last run 14:26:40 UTC, and the next run went back to 2026-12-15T07:00Z.
   - That made a third email in MailDev; it is expected, because I reset follow 7 by hand.
8. **Checks:**
   - `npm run typecheck` and `npx tsc --noEmit -p inertia/tsconfig.json` show only the existing errors in `reviews_controller.ts` and `api_provider.ts`.
   - `npx eslint` on the changed files is clean (one prettier wrap and one `no-await-expression-member` fixed), and the edge template was formatted with prettier.
   - `npm test`: 30 passed.

**Cleanup:** movie 10 is back to 2026-12-16 and movie 56 to 2026-12-15; I changed them with sqlite3, so their `updated_at` was not touched. Follows 5, 6 and 7 are deleted; only follow 1 (peter on movie 2, `alert_sent_at` NULL) remains. `queue_jobs` is empty and the 3 schedule rows are kept. MailDev, the worker and the server I started are all stopped, and no process is left running.

## Not verified, and other notes
- The real 08:00 trigger was not observed; the schedule was only forced due by hand.
- Concurrent execution after a worker crash (stalled-job recovery) was not tested, and neither was a failure of the `alert_sent_at` update.
- With MailDev stopped, the cause of the refused connection is logged as `ESOCKET`, nodemailer's code. The step-8 `SendFollowConfirmation.failed()` has the same weakness and logs an empty cause for this error; I did not change it.
- The real emails come from `alertes@anatoly.test` / "Anatoly", which is what `.env` sets for `MAIL_FROM_*`. `.env.example` says Ciné-club.
- `AGENTS.md` now shows as modified in git status. It was not modified in the snapshot at the start and I did not edit it, so someone else changed it during the session.
- AGENTS.md says the worker listens to `default` and `tmdb`, but it also listens to `mails`. I left that for whoever maintains it.
