import env from '#start/env'
import TmdbMovieNotFoundException from '#exceptions/tmdb_movie_not_found_exception'
import ky, { isHTTPError, type KyInstance } from 'ky'

/**
 * Language of every TMDB request. The seeder and the sync must use the same
 * one, otherwise titles and overviews would flip language on each sync.
 */
const LANGUAGE = 'fr-FR'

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
   * Fetch the details of one movie.
   *
   * Throws TmdbMovieNotFoundException when TMDB answers 404. Any other error
   * (network, timeout, 5xx, 429...) is rethrown unchanged so that callers
   * can retry it.
   */
  async movie(tmdbId: number): Promise<TmdbMovieDetails> {
    try {
      return await this.#client
        .get(`movie/${tmdbId}`, { searchParams: { language: LANGUAGE } })
        .json<TmdbMovieDetails>()
    } catch (error) {
      if (isHTTPError(error) && error.response.status === 404) {
        throw new TmdbMovieNotFoundException(tmdbId, { cause: error })
      }
      throw error
    }
  }
}

export default new TmdbService()
