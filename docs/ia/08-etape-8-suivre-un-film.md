# Étape 8 : suivre un film + email de confirmation

Sous-agent lancé par l'agent principal. Début 14:07 UTC, fin 14:20 UTC, 190 commandes shell.

## Prompt envoyé au sous-agent

You are working in the AdonisJS 7 project at <repo> (TypeScript, ESM, Lucid on SQLite tmp/db.sqlite3 in WAL mode, Inertia + React in inertia/, Luxon, @adonisjs/queue 0.7.0 database driver). Read <repo>/AGENTS.md first and follow it. This is step 8 of a school assignment: let a logged-in user follow an upcoming movie, with a confirmation email.

## Already in place (don't re-derive)
- Queue: `config/queue.ts` declares queue `tmdb` (`queues: { tmdb: {} }`); `npm run worker` = `node ace queue:work --all-queues` (default + declared queues). Job pattern: see app/jobs/sync_movie.ts (static options with `queue`, `retry: { maxRetries, backoff: exponentialBackoff(...) }`, `failed()` logging `error.cause`, logger from '@adonisjs/core/services/logger').
- `app/models/movie.ts`: the single "released / upcoming" rule — exported pure `isUpcomingRelease(releaseDate: string | null, today = todayInParis())`, private `whereUpcoming(query, today)` (`release_date > today`), scopes `upcoming(today?)` / `released(today?)`, instance getter `isUpcoming`. "today" comes from `todayInParis()` which currently lives in `app/services/upcoming_import_service.ts` — that creates a circular import (model ↔ service). FIRST small refactor: move `todayInParis` (and nothing else) to a tiny shared module (e.g. `app/utils/dates.ts`, add an import alias `#utils/*` in package.json imports if needed, like the existing ones), update both importers and the existing test tests/unit/upcoming_import_service.spec.ts. Behaviour unchanged.
- Users: `app/models/user.ts`, seeded users `peter.parker@gmail.com` / `ben.parker@gmail.com`, password `secret`. Auth via session: routes `login`/`logout` exist; `middleware.auth()` / `middleware.guest()` from '#start/kernel'. Routes file start/routes.ts uses `controllers` from '#generated/controllers' and `router.resource('movies', controllers.Movies).only(['index','show'])`.
- Movie detail page: app/controllers/movies_controller.ts (show) + inertia/pages/movies/show.tsx; transformer app/transformers/movie_transformer.ts (toObject has releaseDate ISO, releaseDateText...). Check how the current user is shared with Inertia (inertia middleware / config) and how forms/links post in this codebase (e.g. the logout form, `@adonisjs/inertia/react` `Form`/`Link`, CSRF via shield).
- `database/schema.ts` is regenerated after each migration (never hand-edit); models extend the generated schema classes.

## Spec (assignment step 8)
Install `@adonisjs/mail` with its ace configure command (SMTP transport). Local SMTP is MailDev (`npx maildev`: SMTP on port 1025, web UI and REST API on http://localhost:1080, e.g. GET /email). Put SMTP settings in .env (localhost:1025, no auth) and .env.example; validate them in start/env.ts. You may read/append to .env, never print secrets, never commit it.
Create:
- a table linking a user to a followed movie, that remembers whether the release alert was already sent (e.g. `movie_follows`: id, user_id FK, movie_id FK, `alert_sent_at` nullable timestamp, timestamps). NEW migration only.
- two routes: follow a movie, unfollow it (e.g. POST and DELETE `/movies/:id/follow`, named), inside `middleware.auth()`.
- on the movie page, a button "M'avertir à la sortie" or "Ne plus suivre" depending on the case.
Success criteria:
- only a LOGGED-IN user can follow;
- the button appears only for an UPCOMING movie (use the model rule);
- the server REFUSES to follow an already released movie even if the request bypasses the button (use the same model rule; return a proper error/flash, not a 500);
- a user cannot follow the same movie twice, and the DATABASE guarantees it (unique index on (user_id, movie_id)); the controller should handle a duplicate gracefully (idempotent follow, e.g. firstOrCreate / onConflict ignore);
- if a user or a movie is deleted, its follows disappear with it (FK ON DELETE CASCADE; check SQLite foreign keys are actually enforced in this Lucid/better-sqlite3 setup — PRAGMA foreign_keys — and enable it the same way WAL is enabled in config/database.ts if needed);
- the rule "the movie is not released yet" is written in ONE place and serves both the controller and the display (the Movie model rule above; expose e.g. `isUpcoming` in the transformer for the page);
- when a user follows a movie, they receive a confirmation email, WITHOUT the HTTP response waiting for the sending: an SMTP outage must not make the request fail. Use @adonisjs/queue, not mail's default in-memory `sendLater` (lost on restart). Either configure mail's messenger so `mail.sendLater()` dispatches a job of @adonisjs/queue (official "queue messenger" pattern, see @adonisjs/mail docs/types: `mail.setMessenger`, `sendCompiled`), or dispatch a dedicated job that sends the mail. Email jobs go to a dedicated queue named `mails` (declare it in config/queue.ts so the worker listens to it), with retries + backoff and `failed()` logging. Explain your choice in a short comment. Email content in French, a small class-based mail (`node ace make:mail`) with a plain text and/or simple HTML body: movie title, release date in words, link to the movie page.
- Comments/logs in English, UI and email text in French.
Add relations on the models if useful (User hasMany follows / manyToMany movies; Movie followers), and expose to the page whether the current user follows the movie.

## Verify (mandatory)
Back up first: `sqlite3 tmp/db.sqlite3 ".backup <scratchpad>/db_step8_before.sqlite3"`. Run `node ace migration:run` (show schema.ts got the new table and not the queue tables). Start `npx maildev` (background), `npm run dev`, `npm run worker`, all logged under <scratchpad>; stop only what you start.
Use Playwright (installed in node_modules; use the `chrome` channel — cached firefox/webkit builds don't match) for a real browser flow, and plain HTTP where simpler:
1. Logged out: upcoming movie page shows no follow button (or a login prompt); POST follow without session → redirected to login / 401, no row.
2. Log in as peter → upcoming movie page shows "M'avertir à la sortie"; click → row created, button becomes "Ne plus suivre"; response time not dependent on mail (measure it). Email appears in MailDev (GET http://localhost:1080/email) after the worker processes the `mails` job. Screenshot the movie page before/after to <scratchpad>/step8_*.png.
3. Follow again (replay the POST) → still one row; insert a duplicate with sqlite3 → UNIQUE constraint error.
4. Released movie: no button on its page; forged POST follow (with valid session + CSRF from the browser context) → refused, no row.
5. SMTP outage: stop MailDev, follow another upcoming movie → HTTP request still succeeds quickly, row created; the mails job retries (show attempts in queue_jobs) — then restart MailDev and show it is eventually delivered, or show `failed()` logs after retries (you may temporarily lower retries; revert and say so).
6. Unfollow → row deleted, button back.
7. Cascade: with sqlite3 inside a transaction you roll back, or on a scratch copy of the DB, delete a user/movie that has follows and show the follows are gone (and that foreign_keys is ON for the app connection).
8. `npm run typecheck`, `npx tsc --noEmit -p inertia/tsconfig.json` (only pre-existing errors: providers/api_provider.ts, app/controllers/reviews_controller.ts), `npx eslint` on changed files, `npm test` (add unit/functional tests where cheap, e.g. follow refused for a released movie).
At the end: remove test follows you created (or keep one for peter on an upcoming movie, say which), leave queue_jobs empty, keep the schedule rows, restore any temporarily changed data.

## Rules
- Never commit or push. Don't edit existing migrations or hand-edit schema.ts. Don't touch README.md or AGENTS.md. No temp files left in the repo; no process left running.

## Report back
Files created/modified with role; migration and constraints; routes; how the single release rule is used by controller and page; mail choice (messenger vs job) and why it survives restarts and SMTP outages; foreign keys status; evidence for 1–8 (timings, rows, MailDev API output, screenshot paths); anything uncertain or not verified.

## Commandes lancées (descriptions)

- Explore project structure
- Explore project structure
- Read models, service, configs, job
- Read routes, env, controllers, transformers
- Read models, service, configs, job
- Read routes, env, controllers, transformers
- Read show page and form patterns
- Read show page and form patterns
- Read layout, css, auth middleware, migration, schema
- Read layout, css, auth middleware, migration, schema
- Check running processes and DB state
- Check running processes and DB state
- Check ports, ace processes, DB state
- Check ports, ace processes, DB state
- Back up DB and inspect tests setup
- Back up DB and inspect tests setup
- Move todayInParis to app/utils/dates.ts
- Move todayInParis to app/utils/dates.ts
- Check tsconfig and mail package versions
- Check tsconfig and mail package versions
- List env var names only (no values)
- List env var names only (no values)
- Show non-secret mail/SMTP env values
- Show non-secret mail/SMTP env values
- Back up .env privately and check ace add help
- Back up .env privately and check ace add help
- Install @adonisjs/mail and check configure flags
- Install @adonisjs/mail and check configure flags
- Read mail configure hook
- Read mail configure hook
- Find configure flags in mail build
- Find configure flags in mail build
- Read configure function
- Read configure function
- Run mail configure with SMTP transport
- Run mail configure with SMTP transport
- Restore custom MAIL_FROM values, review diffs
- Restore custom MAIL_FROM values, review diffs
- Look up messenger API in mail types
- Look up messenger API in mail types
- Inspect messenger and sendCompiled types
- Inspect messenger and sendCompiled types
- Check dispatch usage, views dir, URL builder
- Check dispatch usage, views dir, URL builder
- Inspect urlFor and queue dispatch types
- Inspect urlFor and queue dispatch types
- Find URLOptions and Job.dispatch definitions
- Find URLOptions and Job.dispatch definitions
- Find dispatch usage patterns
- Find dispatch usage patterns
- Check queue fakes and test env
- Check queue fakes and test env
- Check .env.test and boringnode queue fakes
- Check .env.test and boringnode queue fakes
- List upcoming/released movies and SMTP config type
- List upcoming/released movies and SMTP config type
- Confirm SMTP timeout options exist
- Confirm SMTP timeout options exist
- Locate nodemailer SMTP types
- Locate nodemailer SMTP types
- Generate movie_follows migration
- Generate movie_follows migration
- Verify better-sqlite3 default foreign_keys
- Verify better-sqlite3 default foreign_keys
- Run migration and inspect regenerated schema
- Run migration and inspect regenerated schema
- Confirm build define; migration status; make:mail help
- Confirm build define; migration status; make:mail help
- Generate the mail class
- Generate the mail class
- Create MovieFollow model and add relations
- Create MovieFollow model and add relations
- Check whether router commit happens outside HTTP
- Check whether router commit happens outside HTTP
- Find where router.commit is called
- Find where router.commit is called
- Write mail class and Edge templates
- Write mail class and Edge templates
- Use unescaped output in text template
- Use unescaped output in text template
- Soften queue comment
- Soften queue comment
- Check Lucid delete return type
- Check Lucid delete return type
- Write controller, routes, show props, transformer
- Write controller, routes, show props, transformer
- Read button and movie-detail CSS
- Read button and movie-detail CSS
- Add follow block to show page and CSS
- Add follow block to show page and CSS
- Check Form component API
- Check Form component API
- Read Form component types
- Read Form component types
- Start MailDev and dev server in background
- Start MailDev and dev server in background
- Wait for dev server and MailDev to be ready
- Check generated files and run typecheck
- Check generated files and run typecheck
- Typecheck the Inertia frontend
- Typecheck the Inertia frontend
- Start queue worker and check processes
- Start queue worker and check processes
- Find playwright package and previous script
- Find playwright package and previous script
- Read login form fields
- Read login form fields
- Step 1: logged-out checks
- Step 1: logged-out checks
- Steps 2-4: follow, replay, released movie
- Steps 2-4: follow, replay, released movie
- Inspect MailDev latest email and queue_jobs
- Inspect MailDev latest email and queue_jobs
- Print MailDev email content
- Look at raw MailDev API response
- Check MailDev version and routes
- Find MailDev 3 REST routes
- List MailDev 3 HTTP routes
- Search MailDev server files for API paths
- Locate MailDev API package
- Find email API paths used by MailDev client
- Find API base path in MailDev 3
- Query MailDev 3 API under /api/email
- Find form styles
- Find form styles
- Stop the follow button from stretching
- Stop the follow button from stretching
- Try a duplicate follow insert in SQLite
- Try a duplicate follow insert in SQLite
- Stop MailDev and follow another movie
- Stop MailDev and follow another movie
- Poll mails job attempts during SMTP outage
- Poll mails job attempts during SMTP outage
- Restart MailDev and wait for the retried email
- Restart MailDev and wait for the retried email
- Unfollow movie 10 via the browser
- Unfollow movie 10 via the browser
- Demonstrate ON DELETE CASCADE and foreign_keys
- Demonstrate ON DELETE CASCADE and foreign_keys
- Inspect QueueManager.fake and Job constructor
- Inspect QueueManager.fake and Job constructor
- Read FakeJobQuery and Job constructor
- Read FakeJobQuery and Job constructor
- Find Job class constructor signature
- Find Job class constructor signature
- Locate Job class declaration
- Locate Job class declaration
- Read Job class members
- Read Job class members
- Check queue service export and mail fake API
- Check queue service export and mail fake API
- Read FakeMailer and Message assertion helpers
- Read FakeMailer and Message assertion helpers
- Fix fake handling in test; check roles
- Fix fake handling in test; check roles
- Use Role enum and run the test suite
- Use Role enum and run the test suite
- Check DB counts; prettier and eslint changed files
- Check DB counts; prettier and eslint changed files
- View the flagged JSX line
- View the flagged JSX line
- Fix JSX apostrophe, re-run lint and typecheck
- Fix JSX apostrophe, re-run lint and typecheck
- Use &apos; entity and re-lint
- Use &apos; entity and re-lint
- Check prettier on existing edge file
- Check prettier on existing edge file
- Format edge templates and review changes
- Format edge templates and review changes
- Build the text body in the mail class
- Build the text body in the mail class
- Run tests and confirm DB untouched
- Run tests and confirm DB untouched
- Restart worker and verify new mail end to end
- Restart worker and verify new mail end to end
- Fire 8 concurrent follow requests
- Fire 8 concurrent follow requests
- Unfollow movie 10 and check final DB state
- Unfollow movie 10 and check final DB state
- Stop dev server, worker and MailDev
- Stop dev server, worker and MailDev
- Stop remaining dev server processes I started
- Confirm all processes stopped; git status
- Inspect untracked docs folder
- Inspect untracked docs folder
- Tidy .env.example mail section
- Tidy .env.example mail section
- Final eslint, prettier and typecheck
- Final eslint, prettier and typecheck
- Remove .env backup and scratch DB copy

## Rapport rendu par le sous-agent

## Step 8 report: follow an upcoming movie, with a confirmation email

Step 8 is done and checked end to end in Chrome through Playwright. Nothing was committed. I stopped the processes I started (dev server, worker, MailDev) and all three ports are free. `README.md` and `AGENTS.md` were not touched.

### Files
**Created**
- `app/utils/dates.ts`: `todayInParis()`, moved out of the upcoming import service. This removes the model ↔ service circular import. Behaviour is the same and the existing tests pass. I added the `#utils/*` alias to `package.json` `imports`.
- `database/migrations/1797257445426_create_movie_follows_table.ts`: the new migration (details below).
- `app/models/movie_follow.ts`: extends the generated `MovieFollowSchema`, with `belongsTo` user and movie.
- `app/services/movie_follow_service.ts`: `follow()` returns `'followed' | 'already_following' | 'released'`, plus `unfollow()` and `isFollowing()`.
- `app/controllers/movie_follows_controller.ts`: `store` and `destroy`. Each sets a French flash message, then redirects to `movies.show`. An unknown movie id gives a 404.
- `app/jobs/send_follow_confirmation.ts`: the email job (queue `mails`).
- `app/mails/movie_follow_confirmation.ts`: made with `node ace make:mail`. French subject, plain-text body built in TypeScript, link from `APP_URL`.
- `resources/views/emails/movie_follow_confirmation_html.edge`: the HTML body (Edge escapes the title). I first wrote the text body as an Edge template too, but Prettier's Edge plugin breaks plain text, so it moved into the class.
- `config/mail.ts`: created by `node ace configure @adonisjs/mail --transports=smtp`. I added SMTP timeouts (10s connect and greeting, 30s socket) so a hung server fails the job quickly, and set brandName to "Ciné-club".
- `tests/functional/movie_follow.spec.ts`: 6 tests, described in check 8.

**Modified**
- `app/models/movie.ts`: imports `todayInParis` from `#utils/dates`; `hasMany follows`.
- `app/models/user.ts`: `hasMany movieFollows`.
- `app/services/upcoming_import_service.ts` and `tests/unit/upcoming_import_service.spec.ts`: import paths only.
- `app/transformers/movie_transformer.ts`: adds `isUpcoming` to `toObject`.
- `app/controllers/movies_controller.ts`: `show` now also sends `isFollowing`.
- `inertia/pages/movies/show.tsx`, `inertia/css/app.css`: the follow block.
- `start/routes.ts`: the two routes.
- `config/queue.ts`: declares the `mails` queue.
- `config/database.ts`: `foreign_keys = ON`.
- `start/env.ts`: validation of `MAIL_MAILER`, `MAIL_FROM_*`, `SMTP_HOST` and `SMTP_PORT`, added by the configure command.
- `adonisrc.ts`: mail provider and commands.
- `.env.example`: a mail section with a MailDev comment.
- `package.json` / `package-lock.json`: `@adonisjs/mail` ^10.4.1.
- Generated, not edited by hand: `database/schema.ts` and the files under `.adonisjs/`.

**`.env`**: the configure command overwrote your `MAIL_FROM_NAME` and `MAIL_FROM_ADDRESS` ("Anatoly" / `alertes@anatoly.test`) with placeholders. I put your values back. The other non-secret lines are identical to before and the secrets are unchanged. Nothing from `.env` was printed.

### Migration and constraints
- Table `movie_follows`: `id`, `user_id` and `movie_id` (both FK with ON DELETE CASCADE), `alert_sent_at` (nullable, not used yet; it is for the release alert), `created_at`, `updated_at`.
- Indexes: a UNIQUE index on `(user_id, movie_id)` and an index on `movie_id`.
- `schema.ts` gained only `MovieFollowSchema`; the queue tables are still excluded.

### Routes
Both are inside `middleware.auth()`:
- `POST /movies/:id/follow`, named `movies.follow`
- `DELETE /movies/:id/follow`, named `movies.unfollow`

### One release rule for the page and the server
Both sides use `Movie#isUpcoming`, which relies on `isUpcomingRelease`:
- **Page:** the transformer exposes `movie.isUpcoming`, and the follow block only renders when it is true. A logged-out visitor sees "Connectez-vous pour être averti par email à sa sortie" instead of the button. A logged-in visitor sees "M'avertir à la sortie" or "Ne plus suivre", depending on `isFollowing`.
- **Server:** `movieFollowService.follow()` returns `'released'` when `!movie.isUpcoming`. The controller then sets an error flash and redirects, never a 500.
- **Duplicates:** `firstOrCreate` (with `$isLocal` telling a new row from an existing one) handles a replayed request. Catching `SQLITE_CONSTRAINT_UNIQUE` covers two requests racing; the unique index is the real guarantee.
- **Unfollow** is allowed even for a released movie.

### Email: a dedicated job rather than mail's messenger
The follow creates the row, then dispatches `SendFollowConfirmation({ followId })`. That only inserts a row into `queue_jobs`; the HTTP request never talks to SMTP.
- **Restarts:** the job lives in the database, not in memory like mail's default `sendLater`, so it survives a restart.
- **SMTP outage:** the job fails and the queue retries it: 5 retries, exponential backoff of 10s, 20s, 40s, 80s, 160s, capped at 5 minutes. After the last retry, `failed()` logs the error and its cause.
- **Why not the queue messenger:** the payload is only an id, so `queue_jobs` holds no copy of the email address or the content. The job also re-reads the follow when it runs and skips the email if the user unfollowed in the meantime.
- If inserting the job itself fails, the follow is kept and the error is logged.
- The reasoning is written as a comment in the job file.

### Foreign keys
- better-sqlite3 is built with `SQLITE_DEFAULT_FOREIGN_KEYS=1` (in `deps/defines.gypi`), so the app connection already had them ON.
- I still set `conn.pragma('foreign_keys = ON')` in `afterCreate`, next to the WAL setting, so it does not depend on the build.
- A test confirms `PRAGMA foreign_keys` returns 1 on the Lucid connection.
- The `sqlite3` command-line tool defaults to OFF: on a copy of the database, deleting a user there left an orphan follow.

### Evidence
Screenshots are in `<scratchpad>/`.

1. **Logged out:** the upcoming movie (id 2) shows the login prompt and no button. A POST follow with a valid CSRF token but no login gets 302 to `/login`, and no row is created. A curl POST with no cookies at all is rejected by the CSRF check (302).
2. **Logged in as peter, follow:** the button reads "M'avertir à la sortie". Clicking it: POST got a 302 in 26 ms, and "Ne plus suivre" appeared after 49 ms. The row was created and the toast confirmed. The worker sent the email in about 1 s. MailDev shows it from Anatoly <alertes@anatoly.test> to peter.parker@gmail.com, subject "Vous suivez « Avengers : Doomsday »", saying "Sortie prévue en salle le 16 décembre 2026" with a link to `http://localhost:3333/movies/2`.
   - **MailDev 3.0 moved its API:** `GET /email` now returns 404; the list is at `GET http://localhost:1080/api/email`.
   - Screenshots: `step8_logged_out.png`, `step8_before_follow.png`, `step8_after_follow.png`.
   - The JSON output is saved in `step8_maildev_first.json`.
   - The first screenshot showed a full-width button; I fixed the CSS and `step8_after_unfollow.png` shows the corrected button.
3. **Duplicates:** replaying the POST gives a 302 and the toast "Vous suivez déjà…"; there is still one row. A manual `sqlite3` INSERT of the same pair fails with "UNIQUE constraint failed: movie_follows.user_id, movie_follows.movie_id". Extra check: 8 parallel POSTs left 1 row and sent 1 email.
4. **Released movie (Clayface, id 4):** no follow block on the page. A forged POST with a valid session and CSRF token gets a 302 back to the movie with the toast "« Clayface » est déjà sorti : il n'est plus possible de le suivre." No row. Screenshot: `step8_released_refused.png`.
5. **SMTP outage:** with MailDev stopped, following Dune (id 10) still answered with a 302 in 61 ms, and the row was created. The `mails` job went through attempts 1, 2 and 3 with growing delays (about 7s, 8s, then 29s before the next run). After restarting MailDev, the next attempt delivered the email and the job left `queue_jobs`. Log: `step8_poll.log`. I did not need to lower the retries, so `failed()` was not exercised.
6. **Unfollow:** DELETE got a 303 in 35 ms, the row was deleted, and the button went back to "M'avertir à la sortie" with a toast. Screenshot: `step8_after_unfollow.png`.
7. **Cascade:** on a scratch copy opened with better-sqlite3 (`foreign_keys` = 1), deleting movie 10 and then user 1 removed their follows. On the real database, inside a transaction I rolled back, deleting peter took the follow count from 1 to 0, and after the rollback it was back to 1.
8. **Checks:**
   - `npm run typecheck` and the separate Inertia `tsc` show only the two existing errors (`providers/api_provider.ts`, `app/controllers/reviews_controller.ts`).
   - ESLint and Prettier pass on every file I changed.
   - `npm test` passes 25 of 25.
   - The 6 new tests cover: foreign keys ON; follow refused for a released movie with nothing queued; follow twice gives one row and one job on `mails`; duplicate rejected by the database; unfollow plus cascade on movie delete; the job sends the email (subject, to, text body) and skips a deleted follow.
   - These tests write to `tmp/db.sqlite3` inside a transaction that is rolled back, with the queue and mail faked. Row counts were the same afterwards.

### Final state
- Kept: one follow, peter on Avengers : Doomsday (movie 2, id 1).
- `queue_jobs` is empty, and both `queue_schedules` rows are intact.
- Movie and user counts are unchanged (142 and 2).
- Backup: `<scratchpad>/db_step8_before.sqlite3`.

### Not verified, or uncertain
- `failed()` after all retries was not triggered; the email was delivered once MailDev came back.
- The UNIQUE-violation catch was probably not reached by a real race: the 8 parallel requests seemed to run one after another, so `firstOrCreate` handled them.
- The confirmation email can be sent twice if the worker crashes between SMTP accepting it and the job being marked done.
- The text body hardcodes "Ciné-club" rather than reading the mail `brandName` setting.
- An untracked `docs/parcours_alerte_sortie.png` appeared at 15:12. I did not create it and left it alone.
