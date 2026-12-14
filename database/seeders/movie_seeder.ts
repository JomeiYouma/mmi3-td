import Movie from '#models/movie'
import tmdb, { type TmdbMovie } from '#services/tmdb_service'
import { toMovieAttributes } from '#services/tmdb_movie_mapper'
import upcomingImportService from '#services/upcoming_import_service'
import { BaseSeeder } from '@adonisjs/lucid/seeders'

const PAGES_TO_FETCH = 5

export default class extends BaseSeeder {
  async run() {
    /**
     * The TMDB ranking shifts between two calls, so the same movie may show
     * up on two pages. Movies are indexed by their TMDB id, which is also
     * the unique key in the database.
     */
    const movies = new Map<number, TmdbMovie>()

    for (let page = 1; page <= PAGES_TO_FETCH; page++) {
      for (const movie of await tmdb.popular(page)) {
        movies.set(movie.id, movie)
      }
    }

    const payload = [...movies.values()].map(toMovieAttributes)

    await Movie.updateOrCreateMany('tmdbId', payload)

    /**
     * The popular list holds almost no upcoming movie: import the upcoming
     * releases in France too, with the same service as the nightly job.
     */
    await upcomingImportService.import()
  }
}
