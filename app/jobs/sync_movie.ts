import { Job, exponentialBackoff } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import logger from '@adonisjs/core/services/logger'
import Movie from '#models/movie'
import TmdbMovieNotFoundException from '#exceptions/tmdb_movie_not_found_exception'
import movieSyncService from '#services/movie_sync_service'

interface SyncMoviePayload {
  /**
   * Local movies.id, not the TMDB id: the TMDB id is read from the row
   * when the job runs, so the payload never holds a stale copy of it.
   */
  movieId: number
}

/**
 * Update one movie from TMDB.
 *
 * One job per movie, so a failure only retries the movie that failed and
 * never blocks or replays the rest of the catalogue.
 */
export default class SyncMovie extends Job<SyncMoviePayload> {
  /**
   * Retry policy for transient TMDB errors (network, timeout, 5xx, 429).
   *
   * The sync runs at night and nobody waits for it, so we can afford to
   * wait for TMDB to come back: 5 retries with an exponential backoff of
   * 10s, 20s, 40s, 80s, 160s (+/- 25% jitter so the retries of many movies
   * do not hit TMDB at the same second), capped at 5 minutes. That covers
   * an outage or a rate limit of about 5 minutes before giving up, which
   * is enough for a nightly batch that will run again the next night.
   */
  static options: JobOptions = {
    queue: 'tmdb',
    retry: {
      maxRetries: 5,
      backoff: exponentialBackoff({ baseDelay: '10s', maxDelay: '5m', multiplier: 2 }),
    },
  }

  async execute() {
    const { movieId } = this.payload

    const movie = await Movie.find(movieId)
    if (!movie) {
      // Deleted between dispatch and execution: nothing left to update.
      logger.info({ movieId }, 'movie %d no longer exists, sync skipped', movieId)
      return
    }

    try {
      const changes = await movieSyncService.sync(movie)

      if (changes.length === 0) {
        logger.debug({ movieId }, 'movie %d already up to date', movieId)
        return
      }

      const columns = changes.map((change) => change.column)
      logger.info(
        { movieId, columns },
        'movie %d synced, %d column(s) changed: %s',
        movieId,
        columns.length,
        columns.join(', ')
      )
    } catch (error) {
      // A 404 will not fix itself: complete normally so the queue does not
      // retry it. Any other error is rethrown and retried by the queue.
      if (error instanceof TmdbMovieNotFoundException) {
        logger.warn(
          { movieId, tmdbId: error.tmdbId },
          'movie %d not found at TMDB (tmdb id %d), sync skipped',
          movieId,
          error.tmdbId
        )
        return
      }
      throw error
    }
  }

  /**
   * Called once every retry has failed. After retries the queue wraps the
   * original error in E_JOB_MAX_ATTEMPTS_REACHED, so log its cause too.
   */
  async failed(error: Error) {
    const { movieId } = this.payload
    const cause = error.cause instanceof Error ? error.cause.message : undefined

    logger.error(
      { movieId, err: error },
      'movie %d sync failed for good: %s',
      movieId,
      cause ? `${error.message} (${cause})` : error.message
    )
  }
}
