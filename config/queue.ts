import env from '#start/env'
import { defineConfig, drivers } from '@adonisjs/queue'

export default defineConfig({
  default: env.get('QUEUE_DRIVER', 'database'),

  adapters: {
    database: drivers.database(),
    sync: drivers.sync(),
  },

  /**
   * Named queues. The worker started with --all-queues listens to "default"
   * and to every queue declared here. TMDB synchronization jobs go to "tmdb",
   * email jobs to "mails".
   */
  queues: {
    tmdb: {},
    mails: {},
  },

  worker: {
    concurrency: 5,
    idleDelay: '2s',
  },

  locations: ['./app/jobs/**/*.{ts,js}'],
})
