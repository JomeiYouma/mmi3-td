import { test } from '@japa/runner'
import { frenchReleaseDate, type TmdbCountryReleaseDates } from '#services/tmdb_service'

const PRIMARY_DATE = '2026-11-06'

function release(release_date: string, type: number, note: string = '') {
  return { release_date: `${release_date}T00:00:00.000Z`, type, certification: '', note }
}

function details(results: TmdbCountryReleaseDates[]) {
  return { release_date: PRIMARY_DATE, release_dates: { results } }
}

test.group('frenchReleaseDate', () => {
  test('prefers the French theatrical release over a limited one', ({ assert }) => {
    const movie = details([
      {
        iso_3166_1: 'FR',
        release_dates: [release('2026-12-02', 2), release('2026-12-23', 3)],
      },
    ])

    assert.equal(frenchReleaseDate(movie), '2026-12-23')
  })

  test('falls back to the earliest limited theatrical release', ({ assert }) => {
    const movie = details([
      {
        iso_3166_1: 'FR',
        release_dates: [release('2026-12-16', 2), release('2026-12-09', 2)],
      },
    ])

    assert.equal(frenchReleaseDate(movie), '2026-12-09')
  })

  test('keeps the earliest theatrical release when there are several', ({ assert }) => {
    const movie = details([
      {
        iso_3166_1: 'FR',
        release_dates: [release('2027-02-10', 3), release('2027-01-06', 3)],
      },
    ])

    assert.equal(frenchReleaseDate(movie), '2027-01-06')
  })

  test('ignores premieres, digital, physical and TV releases', ({ assert }) => {
    const movie = details([
      {
        iso_3166_1: 'FR',
        release_dates: [
          release('2026-05-16', 1, 'Cannes Film Festival'),
          release('2026-06-01', 4),
          release('2026-06-02', 5),
          release('2026-06-03', 6),
          release('2027-01-06', 3),
        ],
      },
    ])

    assert.equal(frenchReleaseDate(movie), '2027-01-06')
  })

  test('ignores the release dates of other countries', ({ assert }) => {
    const movie = details([
      { iso_3166_1: 'US', release_dates: [release('2026-11-20', 3)] },
      { iso_3166_1: 'BE', release_dates: [release('2026-12-17', 3)] },
      { iso_3166_1: 'FR', release_dates: [release('2026-12-23', 3)] },
    ])

    assert.equal(frenchReleaseDate(movie), '2026-12-23')
  })

  test('keeps the day of the UTC datetime whatever the local time zone', ({ assert }) => {
    const movie = details([
      {
        iso_3166_1: 'FR',
        release_dates: [
          { release_date: '2027-01-06T00:00:00.000Z', type: 3, certification: '', note: '' },
        ],
      },
    ])

    assert.equal(frenchReleaseDate(movie), '2027-01-06')
  })

  test('falls back to the primary date without a French theatrical release', ({ assert }) => {
    assert.equal(frenchReleaseDate(details([])), PRIMARY_DATE)
    assert.equal(
      frenchReleaseDate(
        details([
          { iso_3166_1: 'US', release_dates: [release('2026-11-20', 3)] },
          { iso_3166_1: 'FR', release_dates: [release('2026-05-16', 1, 'Cannes Film Festival')] },
        ])
      ),
      PRIMARY_DATE
    )
  })
})
