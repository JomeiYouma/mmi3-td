import { DateTime } from 'luxon'
import logger from '@adonisjs/core/services/logger'
import MovieFollow from '#models/movie_follow'
import { todayInParis } from '#utils/dates'

/**
 * How late a release alert may still go out, in days after the release.
 *
 * Alerts are due from the release day on (release_date <= today, not
 * = today), so the 08:00 run after a missed one (worker stopped, server
 * down) still sends them. A movie can only be followed while upcoming,
 * so a follow on an older release without alert is only there because
 * runs were missed. A week covers a long weekend or a few days of
 * outage, and the movie is still in theaters, so the email is still
 * useful. Beyond that it is noise, and the cap keeps an old backlog (a
 * restored database, a release date moved far back by TMDB) from turning
 * into a mass mailing. Such follows keep alert_sent_at NULL and are
 * simply never alerted.
 */
export const MAX_DAYS_LATE = 7

/**
 * Dedup key of the SendReleaseAlert job of a follow. The queue prefixes it
 * with the job name, and the unique index on (queue, dedup_id) of
 * queue_jobs lets one job per follow exist at a time.
 */
export function releaseAlertDedupId(followId: number): string {
  return `follow-${followId}`
}

/**
 * Selection of the release alerts to send, shared by the DispatchReleaseAlerts
 * job, the SendReleaseAlert job (re-check before sending) and the
 * notify:movie-releases command (--dry-run, "nothing to send").
 */
export class ReleaseAlertService {
  /**
   * The one definition of an alert due on "today" (ISO date, Paris):
   * - the alert was never sent (alert_sent_at IS NULL);
   * - the movie is released, by the release rule of the Movie model
   *   (release_date <= today), and not more than MAX_DAYS_LATE days ago.
   * User and movie are preloaded for the email and the listing.
   */
  dueQuery(today: string = todayInParis()) {
    const oldest = DateTime.fromISO(today).minus({ days: MAX_DAYS_LATE }).toISODate()!

    return MovieFollow.query()
      .whereNull('alertSentAt')
      .whereHas('movie', (movieQuery) => {
        movieQuery.withScopes((scopes) => scopes.released(today)).where('releaseDate', '>=', oldest)
      })
      .preload('user')
      .preload('movie')
      .orderBy('movieId')
      .orderBy('id')
  }

  /**
   * Every alert due today, movie and user loaded.
   */
  async due(today: string = todayInParis()): Promise<MovieFollow[]> {
    return await this.dueQuery(today)
  }

  /**
   * One follow if its alert is still due, otherwise null (follow deleted,
   * alert already sent, movie not out or too old).
   */
  async findDue(followId: number, today: string = todayInParis()): Promise<MovieFollow | null> {
    return this.dueQuery(today).where('movie_follows.id', followId).first()
  }

  /**
   * Record that the alert went out. Called only after the SMTP server
   * accepted the email. A failure here is logged and not thrown: a thrown
   * error would make the queue retry the job, which would send the email
   * a second time right away.
   */
  async markSent(follow: MovieFollow): Promise<void> {
    try {
      follow.alertSentAt = DateTime.now()
      await follow.save()
    } catch (error) {
      logger.error(
        { err: error, followId: follow.id },
        'release alert of follow %d was sent but could not be marked as sent',
        follow.id
      )
    }
  }
}

export default new ReleaseAlertService()
