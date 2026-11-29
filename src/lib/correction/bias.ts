import type { LeadDay, LocalDate } from '../openMeteo'
import type { ErrorDay } from './align'
import { addDays } from './dates'

/** ERA5 reaches a day about 7 days later (on 2026-11-26 the last full day was 19 November). */
export const ERA5_LAG_DAYS = 7
/** How many past errors the bias averages. */
export const BIAS_WINDOW_DAYS = 21

/**
 * The last date whose truth existed when the forecast for `target` at `lead` was issued.
 * That forecast was made on target − lead, and ERA5 was then 7 days behind.
 */
export function lastKnownDate(target: LocalDate, lead: LeadDay): LocalDate {
  return addDays(target, -(lead + ERA5_LAG_DAYS))
}

/**
 * Bias to subtract from the forecast for `target` at `lead`: the mean error of the latest 21 days
 * whose truth was known when that forecast was issued. Nothing later is read, so there is no look-ahead.
 * `null` until a full window exists. `errors` are oldest first, as `errorsFor` gives them.
 */
export function biasFor(errors: ErrorDay[], target: LocalDate, lead: LeadDay, window = BIAS_WINDOW_DAYS): number | null {
  const cutoff = lastKnownDate(target, lead)
  // The known days are the start of the list: skip the later ones from the end, without copying the list.
  let known = errors.length
  while (known > 0 && errors[known - 1].date > cutoff) known--
  if (known < window) return null
  let sum = 0
  for (let i = known - window; i < known; i++) sum += errors[i].error
  return sum / window
}
