import type Movie from '#models/movie'
import type { DateTime } from 'luxon'
import { BaseTransformer } from '@adonisjs/core/transformers'

/**
 * A date in French words: "9 décembre 2026", "1er janvier 2027" (French
 * writes the first day of the month as an ordinal).
 *
 * Formatted on the server from the date's own calendar fields, with no time
 * zone conversion: a date column is read as midnight in the server zone,
 * and toFormat keeps that zone. The browser receives a ready string, so it
 * never parses "AAAA-MM-JJ" with new Date() (midnight UTC, shown as the
 * previous day west of UTC) and SSR and hydration render the same text.
 */
export function frenchDateInWords(date: DateTime): string {
  const day = date.day === 1 ? '1er' : String(date.day)
  return `${day} ${date.setLocale('fr').toFormat('MMMM yyyy')}`
}

export default class MovieTransformer extends BaseTransformer<Movie> {
  /**
   * Lightweight payload used by the listing page and the home rails.
   * releaseDateText is the release date in words, shown instead of the
   * year and rating on the cards of movies not released yet.
   */
  toSummary() {
    return {
      id: this.resource.id,
      title: this.resource.title,
      posterUrl: this.resource.posterUrl,
      releaseYear: this.resource.releaseYear,
      releaseDateText: this.resource.releaseDate
        ? frenchDateInWords(this.resource.releaseDate)
        : null,
      voteAverage: this.resource.voteAverage,
    }
  }

  toObject() {
    return {
      ...this.toSummary(),
      tmdbId: this.resource.tmdbId,
      originalTitle: this.resource.originalTitle,
      overview: this.resource.overview,
      backdropUrl: this.resource.backdropUrl,
      releaseDate: this.resource.releaseDate?.toISODate() ?? null,
      // The Movie model's release rule, also enforced by the follow route.
      isUpcoming: this.resource.isUpcoming,
      voteCount: this.resource.voteCount,
      originalLanguage: this.resource.originalLanguage,
    }
  }
}
