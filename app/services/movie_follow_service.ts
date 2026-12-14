import logger from '@adonisjs/core/services/logger'
import type Movie from '#models/movie'
import type User from '#models/user'
import MovieFollow from '#models/movie_follow'
import SendFollowConfirmation from '#jobs/send_follow_confirmation'

/**
 * - followed: the follow was created and its confirmation email queued;
 * - already_following: nothing changed, no second email;
 * - released: refused, the movie is already out (or has no date).
 */
export type FollowResult = 'followed' | 'already_following' | 'released'

/**
 * better-sqlite3 error code for a UNIQUE violation.
 */
const SQLITE_UNIQUE_VIOLATION = 'SQLITE_CONSTRAINT_UNIQUE'

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === SQLITE_UNIQUE_VIOLATION
}

export class MovieFollowService {
  /**
   * Follow an upcoming movie. Idempotent: following twice keeps one row
   * and sends one email.
   */
  async follow(user: User, movie: Movie): Promise<FollowResult> {
    // The release rule of the Movie model, the same one the page uses to
    // show the button: a forged request cannot follow a released movie.
    if (!movie.isUpcoming) {
      return 'released'
    }

    const follow = await this.#create(user, movie)
    if (!follow) {
      return 'already_following'
    }

    await this.#queueConfirmation(follow)
    return 'followed'
  }

  /**
   * Stop following a movie. Returns false when the user did not follow it.
   * Allowed for a released movie too: there is no reason to keep a follow
   * the user no longer wants.
   */
  async unfollow(user: User, movieId: number): Promise<boolean> {
    const deleted = await MovieFollow.query()
      .where('userId', user.id)
      .where('movieId', movieId)
      .delete()

    return Number(deleted[0] ?? 0) > 0
  }

  /**
   * Whether the user follows the movie.
   */
  async isFollowing(user: User, movie: Movie): Promise<boolean> {
    const follow = await movie.related('follows').query().where('userId', user.id).first()
    return follow !== null
  }

  /**
   * Insert the follow, or return null when it already exists. The unique
   * index on (user_id, movie_id) is the actual guarantee: firstOrCreate
   * covers the usual case (a replayed request), and the UNIQUE violation
   * covers two requests racing between its SELECT and its INSERT.
   */
  async #create(user: User, movie: Movie): Promise<MovieFollow | null> {
    try {
      const follow = await MovieFollow.firstOrCreate({ userId: user.id, movieId: movie.id })
      // $isLocal: created by this call, not fetched from the database.
      return follow.$isLocal ? follow : null
    } catch (error) {
      if (isUniqueViolation(error)) {
        return null
      }
      throw error
    }
  }

  /**
   * Queue the confirmation email. Only a row is inserted in queue_jobs:
   * the request never waits for SMTP. Should even that insert fail, the
   * follow is kept (it is what the user asked for) and the error logged.
   */
  async #queueConfirmation(follow: MovieFollow) {
    try {
      await SendFollowConfirmation.dispatch({ followId: follow.id }).run()
    } catch (error) {
      logger.error(
        { err: error, followId: follow.id },
        'could not queue the confirmation email of follow %d',
        follow.id
      )
    }
  }
}

export default new MovieFollowService()
