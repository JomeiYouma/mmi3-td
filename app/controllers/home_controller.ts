import Movie from '#models/movie'
import MovieTransformer from '#transformers/movie_transformer'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Minimum amount of TMDB votes required for a movie to show up in the
 * "top rated" rail, so a single enthusiastic voter cannot push a movie
 * to the top of the list.
 */
const MIN_VOTES_FOR_TOP_RATED = 500

/**
 * Number of movies shown in each rail of the home page.
 */
const RAIL_SIZE = 6

export default class HomeController {
  async index({ inertia }: HttpContext) {
    const [featured, popular, upcoming, newest, topRated] = await Promise.all([
      /**
       * The banner says "À l'affiche": only a movie already released.
       */
      Movie.query()
        .withScopes((scopes) => scopes.released())
        .whereNotNull('backdropPath')
        .orderBy('popularity', 'desc')
        .first(),

      Movie.query().orderBy('popularity', 'desc').offset(1).limit(RAIL_SIZE),

      /**
       * Closest release first. The id breaks ties between movies released
       * the same day, so the order is stable from one request to the next.
       */
      Movie.query()
        .withScopes((scopes) => scopes.upcoming())
        .orderBy('releaseDate', 'asc')
        .orderBy('id', 'asc')
        .limit(RAIL_SIZE),

      Movie.query()
        .withScopes((scopes) => scopes.released())
        .orderBy('releaseDate', 'desc')
        .limit(RAIL_SIZE),

      Movie.query()
        .where('voteCount', '>=', MIN_VOTES_FOR_TOP_RATED)
        .orderBy('voteAverage', 'desc')
        .limit(RAIL_SIZE),
    ])

    return inertia.render('home', {
      featured: MovieTransformer.transform(featured),
      popular: MovieTransformer.transform(popular).useVariant('toSummary'),
      upcoming: MovieTransformer.transform(upcoming).useVariant('toSummary'),
      newest: MovieTransformer.transform(newest).useVariant('toSummary'),
      topRated: MovieTransformer.transform(topRated).useVariant('toSummary'),
    })
  }
}
