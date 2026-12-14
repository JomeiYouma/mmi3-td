import { DateTime } from 'luxon'

/**
 * Release dates are French theatrical dates, so "today" is the current day
 * in Paris, not on the server clock (which may be UTC): between midnight
 * and 01:00/02:00 Paris time, UTC is still on the previous day.
 */
const TIMEZONE = 'Europe/Paris'

/**
 * Today's date in Paris, as an ISO date ("2026-12-14").
 *
 * Lives in its own module so the Movie model (release rule) and the
 * upcoming import service can both use it without importing each other.
 */
export function todayInParis(now: DateTime = DateTime.now()): string {
  return now.setZone(TIMEZONE).toISODate()!
}
