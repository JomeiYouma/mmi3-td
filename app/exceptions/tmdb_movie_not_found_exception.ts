import { Exception } from '@adonisjs/core/exceptions'

/**
 * Thrown when TMDB answers 404 for a movie id: the movie no longer exists
 * at TMDB. Retrying is pointless, unlike network, 5xx or 429 errors which
 * are left as ordinary errors.
 */
export default class TmdbMovieNotFoundException extends Exception {
  static status = 404
  static code = 'E_TMDB_MOVIE_NOT_FOUND'

  readonly tmdbId: number

  constructor(tmdbId: number, options?: ErrorOptions) {
    super(`TMDB movie ${tmdbId} not found`, options)
    this.tmdbId = tmdbId
  }
}
