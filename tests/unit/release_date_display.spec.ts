import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { isUpcomingRelease } from '#models/movie'
import { frenchDateInWords } from '#transformers/movie_transformer'

test.group('isUpcomingRelease', () => {
  const today = '2026-12-14'

  test('a movie released after today is upcoming', ({ assert }) => {
    assert.isTrue(isUpcomingRelease('2026-12-15', today))
    assert.isTrue(isUpcomingRelease('2027-01-06', today))
  })

  test('a movie released today or before is out', ({ assert }) => {
    assert.isFalse(isUpcomingRelease('2026-12-14', today))
    assert.isFalse(isUpcomingRelease('2025-12-31', today))
  })

  test('a movie without a release date is not upcoming', ({ assert }) => {
    assert.isFalse(isUpcomingRelease(null, today))
  })
})

test.group('frenchDateInWords', () => {
  test('writes a date in words', ({ assert }) => {
    assert.equal(frenchDateInWords(DateTime.fromISO('2026-12-09')), '9 décembre 2026')
  })

  test('keeps the day at a month or year boundary', ({ assert }) => {
    // Shifted by a time zone, these would fall on the previous day,
    // month or year.
    assert.equal(frenchDateInWords(DateTime.fromISO('2026-12-31')), '31 décembre 2026')
    assert.equal(frenchDateInWords(DateTime.fromISO('2027-01-01')), '1er janvier 2027')
  })

  test('uses the calendar day of the date, whatever its zone', ({ assert }) => {
    // Midnight in Los Angeles is already the next day in UTC.
    const date = DateTime.fromISO('2027-03-01', { zone: 'America/Los_Angeles' })
    assert.equal(frenchDateInWords(date), '1er mars 2027')
  })
})
