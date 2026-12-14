import { Job, exponentialBackoff } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import logger from '@adonisjs/core/services/logger'
import mail from '@adonisjs/mail/services/main'
import MovieFollow from '#models/movie_follow'
import MovieReleaseAlert from '#mails/movie_release_alert'
import releaseAlertService from '#services/release_alert_service'
import { todayInParis } from '#utils/dates'

interface SendReleaseAlertPayload {
  /**
   * movie_follows.id. The follow, the user and the movie are read when the
   * job runs.
   */
  followId: number
}

/**
 * Send one release alert: one job per email, so a failed email is retried
 * alone, without resending the others.
 *
 * A user never gets the same alert twice. Each layer covers what the
 * previous one cannot:
 * 1. DispatchReleaseAlerts only picks follows with alert_sent_at NULL.
 * 2. It dispatches this job with a dedup id derived from the follow id
 *    (releaseAlertDedupId). The unique index on (queue, dedup_id) of
 *    queue_jobs allows a single job row per follow, from its dispatch to
 *    its removal (retries keep the same row). A second launch while this
 *    job is pending, delayed (between retries) or running is skipped, so
 *    two jobs for the same follow can never run side by side. The only
 *    way to run it twice concurrently would be the stalled-job recovery
 *    of a worker that died, which re-runs this same job (see below).
 * 3. The job re-reads the follow through the shared selection query and
 *    skips it when the alert was already sent, the follow is gone or the
 *    movie is no longer due. This covers a launch that read the follows
 *    just before a previous job finished: its job is then added (the
 *    first row is gone) but finds alert_sent_at set.
 * 4. alert_sent_at is set only after the SMTP server accepted the email,
 *    inside execute(), so before the job row (and its dedup slot) is
 *    removed: once a new job can be added, the follow is already marked.
 *
 * What remains is the at-least-once limit of any queue: if the worker dies
 * between the SMTP "OK" and the update of alert_sent_at, the recovered job
 * sends the email again. A failed update is logged, not thrown (see
 * markSent), so it does not trigger an immediate resend by the queue.
 */
export default class SendReleaseAlert extends Job<SendReleaseAlertPayload> {
  /**
   * Retries: 30s, 1m, 2m, 4m, 8m, 16m, 30m, 30m (+/- 25% jitter), about
   * 1h30 of SMTP outage. After that the job fails for good and the follow
   * stays unmarked, so the next morning's run tries again (within
   * MAX_DAYS_LATE).
   *
   * Removing the job row on completion and on failure (the default, made
   * explicit) frees its dedup slot; a kept failed row would block the
   * follow's alert for good.
   */
  static options: JobOptions = {
    queue: 'mails',
    retry: {
      maxRetries: 8,
      backoff: exponentialBackoff({ baseDelay: '30s', maxDelay: '30m', multiplier: 2 }),
    },
    removeOnComplete: true,
    removeOnFail: true,
  }

  async execute() {
    const { followId } = this.payload
    const today = todayInParis()

    const follow = await releaseAlertService.findDue(followId, today)
    if (!follow) {
      await this.#logSkip(followId)
      return
    }

    // An SMTP error is thrown from here and retried by the queue; the
    // follow is not marked.
    await mail.send(new MovieReleaseAlert(follow.user, follow.movie, today))
    await releaseAlertService.markSent(follow)

    logger.info(
      { followId, userId: follow.userId, movieId: follow.movieId },
      'release alert sent for follow %d (movie %d)',
      followId,
      follow.movieId
    )
  }

  /**
   * Called once every retry has failed. alert_sent_at stays NULL. After
   * retries the queue wraps the original error in
   * E_JOB_MAX_ATTEMPTS_REACHED, so log its cause too.
   */
  async failed(error: Error) {
    const { followId } = this.payload
    const cause = describeCause(error.cause)

    logger.error(
      { followId, err: error },
      'release alert for follow %d failed for good, not marked as sent: %s',
      followId,
      cause ? `${error.message} (${cause})` : error.message
    )
  }

  /**
   * Log why a follow was skipped. Only for the logs: the decision is made
   * by the selection query.
   */
  async #logSkip(followId: number) {
    const follow = await MovieFollow.find(followId)
    const reason = !follow
      ? 'follow no longer exists'
      : follow.alertSentAt
        ? 'alert already sent'
        : 'movie not due (release date changed or too old)'

    logger.info({ followId }, 'release alert for follow %d skipped: %s', followId, reason)
  }
}

/**
 * Short text for the underlying error. A refused SMTP connection is an
 * AggregateError with an empty message (one error per address tried), so
 * fall back to its code (ECONNREFUSED).
 */
function describeCause(cause: unknown): string | undefined {
  if (!(cause instanceof Error)) {
    return undefined
  }
  const code = (cause as { code?: unknown }).code
  return cause.message || (typeof code === 'string' ? code : cause.name)
}
