import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import Movie from '#models/movie'
import tmdb, { type TmdbMovie, type TmdbService } from '#services/tmdb_service'
import { toMovieAttributes } from '#services/tmdb_movie_mapper'
import { todayInParis } from '#utils/dates'

/**
 * Upper bound on the pages read from TMDB (20 movies per page). The list
 * usually holds a few pages only; the bound protects against an unexpected
 * huge list. Reading also stops at the last page TMDB reports.
 */
export const MAX_UPCOMING_PAGES = 5

export interface UpcomingImportResult {
  /** Movies that were not in the database and have been created. */
  added: number
  /**
   * Movies already in the database (same tmdb_id) that went through the
   * upsert. Counts rows touched, not rows whose values actually changed:
   * Lucid only writes the columns that differ, possibly none.
   */
  updated: number
  /** Movies of the TMDB list left aside: released before today, or no date. */
  skipped: number
}

/**
 * True when the movie is released today or later. Dates are compared as
 * ISO strings ("AAAA-MM-JJ"), whose lexical order is the date order. A
 * movie without a release date is not considered upcoming.
 */
export function isReleasedFrom(movie: Pick<TmdbMovie, 'release_date'>, today: string): boolean {
  return movie.release_date !== '' && movie.release_date >= today
}

/**
 * Import the upcoming theatrical releases in France into the catalogue.
 * Used by the seeder, the ImportUpcomingMovies job and the
 * movies:upcoming command.
 */
export class UpcomingImportService {
  #tmdb: TmdbService

  constructor(tmdbService: TmdbService = tmdb) {
    this.#tmdb = tmdbService
  }

  /**
   * Read the upcoming list, keep the movies released today or later (Paris
   * time) and upsert them on tmdb_id: running it twice never creates a
   * duplicate, a known movie is updated instead.
   *
   * Every page is fetched before anything is written, so a TMDB error
   * leaves the database untouched and the caller can simply retry.
   */
  async import(now: DateTime = DateTime.now()): Promise<UpcomingImportResult> {
    const today = todayInParis(now)

    /**
     * The list may shift between two page requests, so the same movie can
     * appear on two pages. Movies are indexed by their TMDB id.
     */
    const listed = new Map<number, TmdbMovie>()
    for (let page = 1; page <= MAX_UPCOMING_PAGES; page++) {
      const { results, totalPages } = await this.#tmdb.upcoming(page)
      for (const movie of results) {
        listed.set(movie.id, movie)
      }
      if (page >= totalPages) {
        break
      }
    }

    const upcoming = [...listed.values()].filter((movie) => isReleasedFrom(movie, today))
    const skipped = listed.size - upcoming.length

    if (upcoming.length === 0) {
      return { added: 0, updated: 0, skipped }
    }

    /**
     * Same transaction for the lookup and the upsert, so the added/updated
     * split matches what the upsert really did.
     */
    return db.transaction(async (trx) => {
      const tmdbIds = upcoming.map((movie) => movie.id)
      const known = await Movie.query({ client: trx }).whereIn('tmdbId', tmdbIds).select('tmdbId')
      const updated = known.length

      await Movie.updateOrCreateMany('tmdbId', upcoming.map(toMovieAttributes), { client: trx })

      return { added: upcoming.length - updated, updated, skipped }
    })
  }
}

export default new UpcomingImportService()
