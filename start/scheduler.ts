/*
|--------------------------------------------------------------------------
| Scheduler
|--------------------------------------------------------------------------
|
| Recurring jobs, defined in code and versioned with it.
|
| Who registers, who executes:
| - This file is preloaded by the HTTP server only (environment "web" in
|   adonisrc.ts). At each boot it upserts every schedule into the
|   "queue_schedules" table. Each schedule has an explicit, stable id, so a
|   restart updates the same row instead of adding a new one, and keeps its
|   next run as long as the timing does not change.
| - The worker (`npm run worker`) never reads this file. It claims the due
|   rows of "queue_schedules", dispatches their job and computes the next run.
|   Once a schedule is stored, the worker runs it even if the HTTP server is
|   down.
|
| Time zone: always set it explicitly. The default is UTC and the production
| server may run in UTC, while the times below are meant as Paris times.
| With "Europe/Paris", 03:00 stays 03:00 in Paris all year: 02:00 UTC in
| winter (CET) and 01:00 UTC in summer (CEST).
|
*/

import DispatchReleaseAlerts from '#jobs/dispatch_release_alerts'
import ImportUpcomingMovies from '#jobs/import_upcoming_movies'
import SyncAllMovies from '#jobs/sync_all_movies'

const TIMEZONE = 'Europe/Paris'

// Upcoming releases in France, every night at 02:30 Paris time: before the
// full sync, so the movies it adds are synced the same night.
await ImportUpcomingMovies.schedule({})
  .id('import-upcoming-movies')
  .cron('30 2 * * *')
  .timezone(TIMEZONE)
  .run()

// Full catalogue update, every night at 03:00 Paris time.
await SyncAllMovies.schedule({}).id('sync-all-movies').cron('0 3 * * *').timezone(TIMEZONE).run()

// Release alerts, every morning at 08:00 Paris time: after the 03:00 sync,
// so release dates are fresh. Dispatches one email job per alert due today
// (queue "mails"); `node ace notify:movie-releases` runs the same job.
await DispatchReleaseAlerts.schedule({})
  .id('send-release-alerts')
  .cron('0 8 * * *')
  .timezone(TIMEZONE)
  .run()
