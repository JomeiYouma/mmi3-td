import { Job, exponentialBackoff } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import logger from '@adonisjs/core/services/logger'
import mail from '@adonisjs/mail/services/main'
import MovieFollow from '#models/movie_follow'
import MovieFollowConfirmation from '#mails/movie_follow_confirmation'

interface SendFollowConfirmationPayload {
  /**
   * movie_follows.id. The user and the movie are read when the job runs,
   * so the queue row holds no copy of the email address or the title.
   */
  followId: number
}

/**
 * Send the "you follow this movie" email.
 *
 * Why a dedicated job rather than mail.sendLater(): mail's default
 * messenger keeps queued emails in memory, so they are lost when the
 * process stops. This job is stored in queue_jobs (database driver), so
 * it survives a restart, and an SMTP error only fails the job, which the
 * queue retries; the HTTP request that followed the movie has long
 * returned. A job (instead of plugging @adonisjs/queue in as mail's
 * messenger) also lets it re-read the follow when it runs and skip the
 * email if the user unfollowed in the meantime.
 */
export default class SendFollowConfirmation extends Job<SendFollowConfirmationPayload> {
  /**
   * SMTP outages are usually short: 5 retries with an exponential backoff
   * of 10s, 20s, 40s, 80s, 160s (+/- 25% jitter), capped at 5 minutes,
   * cover about 5 minutes of outage. A confirmation email that arrives
   * later than that has lost its point, so the job then gives up.
   */
  static options: JobOptions = {
    queue: 'mails',
    retry: {
      maxRetries: 5,
      backoff: exponentialBackoff({ baseDelay: '10s', maxDelay: '5m', multiplier: 2 }),
    },
  }

  async execute() {
    const { followId } = this.payload

    const follow = await MovieFollow.query()
      .where('id', followId)
      .preload('user')
      .preload('movie')
      .first()

    if (!follow) {
      // Unfollowed (or user/movie deleted) before the job ran: nothing to confirm.
      logger.info({ followId }, 'follow %d no longer exists, confirmation skipped', followId)
      return
    }

    // An SMTP error is thrown from here and retried by the queue.
    await mail.send(new MovieFollowConfirmation(follow.user, follow.movie))

    logger.info(
      { followId, userId: follow.userId, movieId: follow.movieId },
      'follow confirmation sent for follow %d (movie %d)',
      followId,
      follow.movieId
    )
  }

  /**
   * Called once every retry has failed. After retries the queue wraps the
   * original error in E_JOB_MAX_ATTEMPTS_REACHED, so log its cause too.
   */
  async failed(error: Error) {
    const { followId } = this.payload
    const cause = error.cause instanceof Error ? error.cause.message : undefined

    logger.error(
      { followId, err: error },
      'follow confirmation for follow %d failed for good: %s',
      followId,
      cause ? `${error.message} (${cause})` : error.message
    )
  }
}
