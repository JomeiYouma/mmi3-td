import { test } from '@japa/runner'
import type { TmdbMovie } from '#services/tmdb_service'
import { toMovieAttributes } from '#services/tmdb_movie_mapper'

const tmdbMovie: TmdbMovie = {
  id: 1400940,
  title: 'Clayface',
  original_title: 'Clayface',
  overview: 'Un acteur défiguré devient un monstre d’argile.',
  poster_path: '/poster.jpg',
  backdrop_path: null,
  release_date: '2026-10-19',
  vote_average: 7.709,
  vote_count: 1037,
  popularity: 224.6656,
  original_language: 'en',
}

test.group('toMovieAttributes', () => {
  test('maps every TMDB field to its model attribute', ({ assert }) => {
    const { releaseDate, ...attributes } = toMovieAttributes(tmdbMovie)

    assert.deepEqual(attributes, {
      tmdbId: 1400940,
      title: 'Clayface',
      originalTitle: 'Clayface',
      overview: 'Un acteur défiguré devient un monstre d’argile.',
      posterPath: '/poster.jpg',
      backdropPath: null,
      voteAverage: 7.709,
      voteCount: 1037,
      popularity: 224.6656,
      originalLanguage: 'en',
    })
    assert.equal(releaseDate?.toISODate(), '2026-10-19')
  })

  test('stores an empty overview and an empty release date as null', ({ assert }) => {
    const attributes = toMovieAttributes({ ...tmdbMovie, overview: '', release_date: '' })

    assert.isNull(attributes.overview)
    assert.isNull(attributes.releaseDate)
  })
})
