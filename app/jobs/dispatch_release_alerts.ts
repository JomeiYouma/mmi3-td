import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import logger from '@adonisjs/core/services/logger'
import SendReleaseAlert from '#jobs/send_release_alert'
import releaseAlertService, { releaseAlertDedupId } from '#services/release_alert_service'

/**
 * Release alerts of the day: dispatch one SendReleaseAlert job per due
 * follow. Run by the scheduler every morning (start/scheduler.ts) and by
 * `node ace notify:movie-releases`.
 *
 * This job sends nothing itself. Each dispatch carries a dedup id, so
 * running it again while alerts are still queued adds no job for them
 * (see SendReleaseAlert for the whole duplicate protection). Dedup only
 * works with single dispatches, not dispatchMany: one insert per alert,
 * which is fine for the handful of alerts of a day.
 */
export default class DispatchReleaseAlerts extends Job<Record<string, never>> {
  static options: JobOptions = {
    queue: 'mails',
    maxRetries: 2,
  }

  async execute() {
    const follows = await releaseAlertService.due()

    if (follows.length === 0) {
      logger.info('no release alert to send')
      return
    }

    let added = 0
    let skipped = 0
    for (const follow of follows) {
      const { deduped } = await SendReleaseAlert.dispatch({ followId: follow.id })
        .dedup({ id: releaseAlertDedupId(follow.id) })
        .run()

      if (deduped === 'skipped') {
        skipped++
      } else {
        added++
      }
    }

    logger.info(
      { added, skipped },
      'dispatched %d SendReleaseAlert job(s), %d already queued',
      added,
      skipped
    )
  }

  /**
   * A retry re-runs the selection: follows dispatched before the failure
   * are deduped or already marked as sent.
   */
  async failed(error: Error) {
    logger.error({ err: error }, 'release alerts dispatch failed: %s', error.message)
  }
}
