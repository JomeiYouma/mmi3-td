import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { isReleasedFrom } from '#services/upcoming_import_service'
import { todayInParis } from '#utils/dates'

test.group('todayInParis', () => {
  test('uses the Paris day, not the UTC day, just after midnight in Paris', ({ assert }) => {
    // 23:30 UTC on Dec 14 is 00:30 on Dec 15 in Paris (UTC+1 in winter).
    const now = DateTime.fromISO('2026-12-14T23:30:00Z')

    assert.equal(now.toUTC().toISODate(), '2026-12-14')
    assert.equal(todayInParis(now), '2026-12-15')
  })

  test('follows summer time (UTC+2)', ({ assert }) => {
    // 22:30 UTC on Jul 14 is 00:30 on Jul 15 in Paris.
    assert.equal(todayInParis(DateTime.fromISO('2026-07-14T22:30:00Z')), '2026-07-15')
  })
})

test.group('isReleasedFrom', () => {
  const today = '2026-12-16'

  test('keeps movies released today or later', ({ assert }) => {
    assert.isTrue(isReleasedFrom({ release_date: '2026-12-16' }, today))
    assert.isTrue(isReleasedFrom({ release_date: '2027-01-06' }, today))
  })

  test('drops past releases and unknown dates', ({ assert }) => {
    assert.isFalse(isReleasedFrom({ release_date: '2026-12-15' }, today))
    assert.isFalse(isReleasedFrom({ release_date: '2025-12-31' }, today))
    assert.isFalse(isReleasedFrom({ release_date: '' }, today))
  })
})
