import Movie from '#models/movie'
import tmdb, { type TmdbService } from '#services/tmdb_service'
import { toMovieAttributes } from '#services/tmdb_movie_mapper'
import { DateTime } from 'luxon'

/**
 * One changed column. `column` is the database column name (snake_case,
 * e.g. "vote_count"), not the model attribute name. Dates are given as
 * ISO dates ("2026-12-11") so the change list can be logged or displayed
 * as is.
 */
export interface MovieChange {
  column: string
  before: unknown
  after: unknown
}

export class MovieSyncService {
  #tmdb: TmdbService

  constructor(tmdbService: TmdbService = tmdb) {
    this.#tmdb = tmdbService
  }

  /**
   * Update a movie from its TMDB details and return the changed columns.
   * The row is saved only when at least one column changed; an empty
   * array means nothing was written.
   *
   * Throws TmdbMovieNotFoundException when the movie no longer exists at
   * TMDB; any other TMDB error is propagated unchanged.
   */
  async sync(movie: Movie): Promise<MovieChange[]> {
    const details = await this.#tmdb.movie(movie.tmdbId)

    /**
     * tmdb_id is merged too but never changes: it is the id just fetched.
     */
    movie.merge(toMovieAttributes(details))

    if (!movie.$isDirty) {
      return []
    }

    /**
     * Read the diff before saving: save() resets $original and $dirty.
     */
    const changes = Object.entries(movie.$dirty).map(([attribute, after]) => ({
      column: Movie.$getColumn(attribute)?.columnName ?? attribute,
      before: toPlainValue(movie.$original[attribute]),
      after: toPlainValue(after),
    }))

    await movie.save()

    return changes
  }
}

function toPlainValue(value: unknown): unknown {
  return DateTime.isDateTime(value) ? value.toISODate() : value
}

export default new MovieSyncService()
