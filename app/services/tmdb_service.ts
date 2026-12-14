import env from '#start/env'
import TmdbMovieNotFoundException from '#exceptions/tmdb_movie_not_found_exception'
import ky, { isHTTPError, type KyInstance } from 'ky'

/**
 * Language of every TMDB request. The seeder and the sync must use the same
 * one, otherwise titles and overviews would flip language on each sync.
 */
const LANGUAGE = 'fr-FR'

/**
 * Country of the release dates: theatrical releases in France, both for the
 * upcoming list and for the date picked from the movie details.
 */
const REGION = 'FR'

/**
 * Movie fields returned by the list endpoints and by the details endpoint.
 * https://developer.themoviedb.org/reference/movie-popular-list
 */
export interface TmdbMovie {
  id: number
  title: string
  original_title: string
  overview: string
  poster_path: string | null
  backdrop_path: string | null
  release_date: string
  vote_average: number
  vote_count: number
  popularity: number
  original_language: string
}

/**
 * The details endpoint returns every TmdbMovie field plus extra ones.
 * Only the extra fields that may be useful are typed here.
 * https://developer.themoviedb.org/reference/movie-details
 */
export interface TmdbMovieDetails extends TmdbMovie {
  runtime: number | null
  status: string
  tagline: string
  genres: { id: number; name: string }[]
  /**
   * Present because movie() always requests append_to_response=release_dates.
   */
  release_dates: { results: TmdbCountryReleaseDates[] }
}

/**
 * Release types used by TMDB in release_dates.
 * https://developer.themoviedb.org/reference/movie-release-dates
 */
export const TMDB_RELEASE_TYPE = {
  premiere: 1,
  theatricalLimited: 2,
  theatrical: 3,
  digital: 4,
  physical: 5,
  tv: 6,
} as const

/**
 * Release dates of a movie in one country.
 */
export interface TmdbCountryReleaseDates {
  iso_3166_1: string
  release_dates: {
    /**
     * ISO datetime, e.g. "2027-01-06T00:00:00.000Z".
     */
    release_date: string
    type: number
    certification: string
    note: string
  }[]
}

/**
 * One page of a paginated list endpoint.
 */
export interface TmdbMoviePage {
  results: TmdbMovie[]
  totalPages: number
}

/**
 * Release date to store for a movie: its French theatrical release date
 * when TMDB knows one, otherwise the primary (worldwide) release date.
 *
 * The upcoming list (region FR) already returns the French date, while the
 * details endpoint returns the primary one. Without this choice the import
 * and the sync would overwrite each other's date every night.
 *
 * Rule: among the FR release dates, the earliest theatrical one (type 3);
 * if there is none, the earliest limited theatrical one (type 2). Premieres
 * (festivals), digital, physical and TV releases are ignored.
 *
 * TMDB stores these dates at midnight UTC ("2027-01-06T00:00:00.000Z") and
 * the upcoming list returns the same day ("2027-01-06"), so the date part of
 * the string is kept as is. Converting it to a local time zone could move it
 * to the previous day west of UTC.
 */
export function frenchReleaseDate(
  details: Pick<TmdbMovieDetails, 'release_date' | 'release_dates'>
): string {
  const country = details.release_dates?.results.find((entry) => entry.iso_3166_1 === REGION)
  const dates = country?.release_dates ?? []

  for (const type of [TMDB_RELEASE_TYPE.theatrical, TMDB_RELEASE_TYPE.theatricalLimited]) {
    const days = dates
      .filter((date) => date.type === type && date.release_date)
      .map((date) => date.release_date.slice(0, 10))
      .sort()

    if (days.length > 0) {
      return days[0]
    }
  }

  return details.release_date
}

export class TmdbService {
  #client: KyInstance

  constructor() {
    this.#client = ky.create({
      prefix: env.get('TMDB_BASE_URL'),
      headers: {
        Authorization: `Bearer ${env.get('TMDB_READ_ACCESS_TOKEN').release()}`,
        Accept: 'application/json',
      },
      /**
       * No retry in ky: retries are the queue's job (SyncMovie has its own
       * backoff). With ky's default of 2 retries, every queue attempt would
       * send up to 3 requests and multiply the load on TMDB.
       */
      retry: 0,
    })
  }

  /**
   * Fetch one page of popular movies (20 movies per page).
   */
  async popular(page: number = 1): Promise<TmdbMovie[]> {
    const response = await this.#client
      .get('movie/popular', { searchParams: { page, language: LANGUAGE } })
      .json<{ results: TmdbMovie[] }>()

    return response.results
  }

  /**
   * Fetch one page of the upcoming theatrical releases in France (20 movies
   * per page), with the total number of pages so callers know when to stop.
   *
   * TMDB builds this list from a date window and may still return movies
   * whose release date is already past: callers must filter by date.
   * https://developer.themoviedb.org/reference/movie-upcoming-list
   */
  async upcoming(page: number = 1): Promise<TmdbMoviePage> {
    const response = await this.#client
      .get('movie/upcoming', { searchParams: { page, language: LANGUAGE, region: REGION } })
      .json<{ results: TmdbMovie[]; total_pages: number }>()

    return { results: response.results, totalPages: response.total_pages }
  }

  /**
   * Fetch the details of one movie. Its release_date is replaced by the
   * French theatrical date when there is one (see frenchReleaseDate), so it
   * matches the date stored by the upcoming import.
   *
   * Throws TmdbMovieNotFoundException when TMDB answers 404. Any other error
   * (network, timeout, 5xx, 429...) is rethrown unchanged so that callers
   * can retry it.
   */
  async movie(tmdbId: number): Promise<TmdbMovieDetails> {
    try {
      const details = await this.#client
        .get(`movie/${tmdbId}`, {
          searchParams: { language: LANGUAGE, append_to_response: 'release_dates' },
        })
        .json<TmdbMovieDetails>()

      return { ...details, release_date: frenchReleaseDate(details) }
    } catch (error) {
      if (isHTTPError(error) && error.response.status === 404) {
        throw new TmdbMovieNotFoundException(tmdbId, { cause: error })
      }
      throw error
    }
  }
}

export default new TmdbService()
