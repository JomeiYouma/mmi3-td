import type Movie from '#models/movie'
import type { TmdbMovie } from '#services/tmdb_service'
import { DateTime } from 'luxon'

/**
 * Movie model attributes that come from TMDB.
 */
export type MovieAttributes = Pick<
  Movie,
  | 'tmdbId'
  | 'title'
  | 'originalTitle'
  | 'overview'
  | 'posterPath'
  | 'backdropPath'
  | 'releaseDate'
  | 'voteAverage'
  | 'voteCount'
  | 'popularity'
  | 'originalLanguage'
>

/**
 * Single place where a TMDB movie is converted to Movie attributes.
 * Used by the seeder and by the sync service.
 *
 * TMDB sends an empty string when the overview or the release date is
 * unknown: both are stored as null.
 */
export function toMovieAttributes(movie: TmdbMovie): MovieAttributes {
  return {
    tmdbId: movie.id,
    title: movie.title,
    originalTitle: movie.original_title,
    overview: movie.overview || null,
    posterPath: movie.poster_path,
    backdropPath: movie.backdrop_path,
    releaseDate: movie.release_date ? DateTime.fromISO(movie.release_date) : null,
    voteAverage: movie.vote_average,
    voteCount: movie.vote_count,
    popularity: movie.popularity,
    originalLanguage: movie.original_language,
  }
}
