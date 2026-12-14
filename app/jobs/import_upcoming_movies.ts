import { Job, exponentialBackoff } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import logger from '@adonisjs/core/services/logger'
import upcomingImportService from '#services/upcoming_import_service'

/**
 * Import the upcoming theatrical releases in France.
 *
 * Scheduled every night before the full sync (start/scheduler.ts), so the
 * movies it adds are synced the same night.
 */
export default class ImportUpcomingMovies extends Job<Record<string, never>> {
  /**
   * Same retry policy as SyncMovie, for the same transient TMDB errors.
   * Retrying is safe: nothing is written until every page is fetched, and
   * the write is an upsert on tmdb_id.
   */
  static options: JobOptions = {
    queue: 'tmdb',
    retry: {
      maxRetries: 5,
      backoff: exponentialBackoff({ baseDelay: '10s', maxDelay: '5m', multiplier: 2 }),
    },
  }

  async execute() {
    const { added, updated, skipped } = await upcomingImportService.import()

    logger.info(
      { added, updated, skipped },
      'upcoming movies imported: %d added, %d updated, %d skipped (past or no release date)',
      added,
      updated,
      skipped
    )
  }

  /**
   * Called once every retry has failed. After retries the queue wraps the
   * original error in E_JOB_MAX_ATTEMPTS_REACHED, so log its cause too.
   */
  async failed(error: Error) {
    const cause = error.cause instanceof Error ? error.cause.message : undefined

    logger.error(
      { err: error },
      'upcoming movies import failed for good: %s',
      cause ? `${error.message} (${cause})` : error.message
    )
  }
}
