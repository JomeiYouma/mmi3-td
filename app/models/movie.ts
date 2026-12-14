import env from '#start/env'
import { hasMany, scope } from '@adonisjs/lucid/orm'
import type { HasMany } from '@adonisjs/lucid/types/relations'
import { MovieSchema } from '#database/schema'
import type { LucidModel, ModelQueryBuilderContract } from '@adonisjs/lucid/types/model'
import { todayInParis } from '#utils/dates'
import MovieFollow from '#models/movie_follow'

/**
 * The release rule, defined once for the queries (scopes below) and the
 * display (isUpcoming): a movie is upcoming when its release date is
 * strictly after today, today being the current day in Paris since
 * release dates are French theatrical dates. A movie released today is
 * out. A movie without a release date is neither upcoming nor released.
 *
 * Dates are compared as ISO strings ("AAAA-MM-JJ"), whose lexical order is
 * the date order: SQLite stores the date column as such a string. The rule
 * has two sides, kept next to each other: isUpcomingRelease for a loaded
 * movie, whereUpcoming for SQL (a NULL date never matches "> today").
 */
export function isUpcomingRelease(
  releaseDate: string | null,
  today: string = todayInParis()
): boolean {
  return releaseDate !== null && releaseDate > today
}

function whereUpcoming(query: ModelQueryBuilderContract<LucidModel>, today: string) {
  query.where('releaseDate', '>', today)
}

export default class Movie extends MovieSchema {
  /**
   * The users waiting for this movie's release alert.
   */
  @hasMany(() => MovieFollow)
  declare follows: HasMany<typeof MovieFollow>

  /**
   * Movies not released yet (see isUpcomingRelease). "today" can be given
   * to pin the clock, e.g. in tests.
   */
  static upcoming = scope((query, today: string = todayInParis()) => {
    whereUpcoming(query, today)
  })

  /**
   * Movies already out: a known release date that is not upcoming.
   */
  static released = scope((query, today: string = todayInParis()) => {
    query.whereNotNull('releaseDate').whereNot((subQuery) => whereUpcoming(subQuery, today))
  })

  get posterUrl(): string | null {
    return this.posterPath ? `${env.get('TMDB_IMAGE_BASE_URL')}/w500${this.posterPath}` : null
  }

  get backdropUrl(): string | null {
    return this.backdropPath ? `${env.get('TMDB_IMAGE_BASE_URL')}/w1280${this.backdropPath}` : null
  }

  get releaseYear(): number | null {
    return this.releaseDate ? this.releaseDate.year : null
  }

  /**
   * True when the movie is not released yet (see isUpcomingRelease).
   */
  get isUpcoming(): boolean {
    return isUpcomingRelease(this.releaseDate?.toISODate() ?? null)
  }
}
