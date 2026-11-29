import type { Hour } from './hours'
import type { LocalDate, LocalDateTime } from './openMeteo'

/**
 * "Best days to run" (docs/design/run-verdict.dc.html): a score from 0 to 100 for each day, for someone who runs
 * 30 to 90 minutes outdoors in Kos. Each hour starts at 100 and loses points; a day takes its best two hours in a row.
 */

export type RunWindow = 'morning' | 'midday' | 'evening' | 'any'

/** The hours a two-hour run may start and end in: Morning 07–10 has the runs 07–09 and 08–10. */
export const WINDOWS: Record<RunWindow, { label: string; from: number; to: number }> = {
  morning: { label: 'Morning', from: 7, to: 10 },
  midday: { label: 'Midday', from: 11, to: 15 },
  evening: { label: 'Evening', from: 16, to: 20 },
  any: { label: 'Any time', from: 7, to: 20 },
}

export type Band = 'good' | 'ok' | 'poor'

/** Good from 75, OK from 50 to 74, Poor under 50. */
export function bandOf(score: number): Band {
  return score >= 75 ? 'good' : score >= 50 ? 'ok' : 'poor'
}

/** Points off one hour, as the design's "How we score" table sets out. */
export function pointsOff(h: Hour): number {
  let off = 0
  // Rain chance: nothing up to 20 %, 0.8 a point up to 50 %, then 1.2; and 20 more if it rains over 0.5 mm.
  if (h.rainChance > 20) off += h.rainChance <= 50 ? 0.8 * (h.rainChance - 20) : 24 + 1.2 * (h.rainChance - 50)
  if (h.rain > 0.5) off += 20
  // Wind: nothing up to 15 km/h, 1.5 a km/h up to 30, then 3.
  if (h.wind > 15) off += h.wind <= 30 ? 1.5 * (h.wind - 15) : 22.5 + 3 * (h.wind - 30)
  // Gusts: 1 a km/h above 40.
  if (h.gust > 40) off += h.gust - 40
  // Temperature: nothing from 8 to 16 °C, 4 a degree above, 3 a degree below.
  if (h.temp > 16) off += 4 * (h.temp - 16)
  else if (h.temp < 8) off += 3 * (8 - h.temp)
  // Humidity, as dew point: nothing up to 12 °C, 4 a degree up to 16, then 8.
  if (h.dew > 12) off += h.dew <= 16 ? 4 * (h.dew - 12) : 16 + 8 * (h.dew - 16)
  return off
}

export function hourScore(h: Hour): number {
  return Math.max(0, 100 - pointsOff(h))
}

/** Half to even (16.5 → 16, 17.5 → 18), the rounding the design's numbers were made with. */
export function roundHalfEven(x: number): number {
  const r = Math.round(x)
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r
}

export interface RunDay {
  date: LocalDate
  /** 0 to 100: the mean of the two hours' scores, rounded. */
  score: number
  band: Band
  /** "07:00" and "09:00" */
  start: string
  end: string
  /** One of the two hours is mostly before sunrise or after sunset. */
  dark: boolean
  /** "Dry", "Light wind", "Cool"…, in the order of the sentence. */
  chips: string[]
  /** "No rain, light wind, 14 °C." */
  sentence: string
}

export interface Daylight {
  time: LocalDate[]
  sunrise: LocalDateTime[]
  sunset: LocalDateTime[]
}

const hh = (hour: number) => String(hour).padStart(2, '0')

/** The words for a run, from the worst of its two hours (the mean for temperature). */
export function describe(a: Hour, b: Hour): { chips: string[]; sentence: string } {
  const chance = Math.max(a.rainChance, b.rainChance)
  const wet = Math.max(a.rain, b.rain) > 0.5
  const wind = Math.max(a.wind, b.wind)
  const gust = Math.max(a.gust, b.gust)
  const dew = Math.max(a.dew, b.dew)
  const temp = (a.temp + b.temp) / 2
  const chips: string[] = []
  const words: string[] = []
  const say = (chip: string, text: string) => {
    chips.push(chip)
    words.push(text)
  }

  if (chance > 50) say('Rain likely', `Rain likely (${chance}%)`)
  else if (chance > 20 || wet) say('Rain possible', `Rain possible (${chance}%)`)
  else say('Dry', 'No rain')

  if (wind > 30) say('Windy', `windy, ${roundHalfEven(wind)} km/h`)
  else if (wind > 15) say('Breezy', `breezy, ${roundHalfEven(wind)} km/h`)
  else say('Light wind', 'light wind')

  if (gust > 40) say('Gusty', `gusts to ${roundHalfEven(gust)} km/h`)

  if (dew > 16) say('Very humid', 'very humid')
  else if (dew >= 14) say('Humid', 'humid')
  else if (dew > 12) say('A little humid', 'a little humid')

  // Cool and Mild come from the design; Cold, Warm and Hot follow the score's own limits (8 and 16 °C) further out.
  chips.push(temp < 8 ? 'Cold' : temp <= 16 ? 'Cool' : temp <= 22 ? 'Mild' : temp <= 28 ? 'Warm' : 'Hot')
  words.push(`${roundHalfEven(temp)} °C`)

  return { chips, sentence: `${words.join(', ')}.` }
}

/**
 * Each day's best run in the window: the two hours in a row with the highest mean score, the earlier on a tie.
 * Today counts only runs that have not started by `now`; a day with no run left is left out.
 */
export function runDays(hours: Hour[], daylight: Daylight, window: RunWindow, now: LocalDateTime): RunDay[] {
  const at = new Map(hours.map((h, i) => [h.time, i]))
  const { from, to } = WINDOWS[window]
  const today = now.slice(0, 10)
  return daylight.time.flatMap((date, d) => {
    if (date < today) return []
    let best: { raw: number; start: number; a: Hour; b: Hour } | null = null
    for (let s = from; s + 2 <= to; s++) {
      const first = `${date}T${hh(s)}:00`
      const i = at.get(first)
      const j = at.get(`${date}T${hh(s + 1)}:00`)
      if (i === undefined || j === undefined || first < now) continue
      const raw = (hourScore(hours[i]) + hourScore(hours[j])) / 2
      if (best === null || raw > best.raw) best = { raw, start: s, a: hours[i], b: hours[j] }
    }
    if (best === null) return []
    // An hour is dark when its middle is before sunrise or after sunset.
    const darkHour = (hour: number) => {
      const middle = `${date}T${hh(hour)}:30`
      return middle < daylight.sunrise[d] || middle > daylight.sunset[d]
    }
    const score = roundHalfEven(best.raw)
    return [
      {
        date,
        score,
        band: bandOf(score),
        start: `${hh(best.start)}:00`,
        end: `${hh(best.start + 2)}:00`,
        dark: darkHour(best.start) || darkHour(best.start + 1),
        ...describe(best.a, best.b),
      },
    ]
  })
}

const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', timeZone: 'UTC' })
/** "Thursday 26" */
export const longDayLabel = (date: LocalDate) => longDay.format(new Date(`${date}T00:00:00Z`))

export interface RunSummary {
  /** At least one day is Good. */
  anyGood: boolean
  /** "Best days to run: Thursday 26 and Friday 27." */
  head: string
  /** "Thursday 26, 07:00–09:00: no rain, light wind, 14 °C." */
  sub: string | null
  /** "Avoid: Monday 30. …" for the worst Poor day, else "Weakest: …" for the lowest score. */
  avoid: string | null
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** The box's headline: the best one or two Good days, the best run, and the day to avoid. Ties go to the earlier day. */
export function runSummary(days: RunDay[]): RunSummary {
  if (days.length === 0) return { anyGood: false, head: 'No run left in this time.', sub: null, avoid: null }
  const byScore = [...days].sort((x, y) => y.score - x.score)
  const good = byScore.filter((d) => d.band === 'good')
  const best = byScore[0]
  const head =
    good.length >= 2
      ? `Best days to run: ${longDayLabel(good[0].date)} and ${longDayLabel(good[1].date)}.`
      : good.length === 1
        ? `Best day to run: ${longDayLabel(good[0].date)}.`
        : 'No day reaches Good.'
  const when = `${best.start}–${best.end}${best.dark ? ', in the dark' : ''}`
  const sub = `${longDayLabel(best.date)}, ${when}: ${lowerFirst(best.sentence)}`
  const worst = byScore.reduce((w, d) => (d.score < w.score ? d : w))
  const avoid =
    days.length < 2 ? null : `${worst.band === 'poor' ? 'Avoid' : 'Weakest'}: ${longDayLabel(worst.date)}. ${worst.sentence}`
  return { anyGood: good.length > 0, head, sub, avoid }
}
