import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import logger from '@adonisjs/core/services/logger'
import Movie from '#models/movie'
import SyncMovie from '#jobs/sync_movie'

/**
 * Full catalogue update: dispatch one SyncMovie job per movie.
 *
 * This job never calls TMDB itself. It only fans out, so it stays fast and
 * each movie gets its own retries.
 */
export default class SyncAllMovies extends Job<Record<string, never>> {
  static options: JobOptions = {
    queue: 'tmdb',
    maxRetries: 2,
  }

  async execute() {
    // Only the ids are needed: the SyncMovie jobs reload each row.
    const rows = await Movie.query().select('id').orderBy('id')
    const payloads = rows.map((movie) => ({ movieId: movie.id }))

    if (payloads.length === 0) {
      logger.info('no movie to sync')
      return
    }

    // One batch insert instead of one query per movie.
    const { jobIds } = await SyncMovie.dispatchMany(payloads).run()

    logger.info({ count: jobIds.length }, 'dispatched %d SyncMovie job(s)', jobIds.length)
  }

  async failed(error: Error) {
    logger.error({ err: error }, 'full movie sync dispatch failed: %s', error.message)
  }
}
