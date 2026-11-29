import { describe, expect, it } from 'vitest'
import forecastJson from './fixtures/kos-forecast.json'
import { toHours, type Hour } from './hours'
import type { ForecastResponse } from './openMeteo'
import { bandOf, describe as describeRun, hourScore, pointsOff, roundHalfEven, runDays, runSummary, type RunWindow } from './runScore'

const forecast = forecastJson as unknown as ForecastResponse
const hours = toHours(forecast.hourly)
// The fixture was issued on 25 November at 22:45, so today has no run left.
const NOW = forecast.current.time
const days = (w: RunWindow) => runDays(hours, forecast.daily, w, NOW)
const day = (w: RunWindow, date: string) => days(w).find((d) => d.date === date)!

const hour = (over: Partial<Hour> = {}): Hour => ({
  time: '2026-11-26T07:00',
  temp: 12,
  dew: 5,
  wind: 5,
  gust: 10,
  windDir: 0,
  rain: 0,
  rainChance: 0,
  ...over,
})

describe("Petros's two checks on the fixture of 25 November", () => {
  it('Thursday 26, Morning: 100, at 07:00–09:00', () => {
    expect(day('morning', '2026-11-26')).toMatchObject({ score: 100, start: '07:00', end: '09:00', band: 'good' })
  })

  it('Monday 30, Morning: 44, with rain likely (68%)', () => {
    const d = day('morning', '2026-11-30')
    expect(d).toMatchObject({ score: 44, band: 'poor' })
    expect(d.sentence).toContain('Rain likely (68%)')
  })
})

// Every card of docs/design/run-verdict.dc.html: window, day, score, run, chips and sentence.
const DESIGN: [RunWindow, string, number, string, string[], string][] = [
  ["morning", "2026-11-26", 100, "07:00-09:00", ["Dry","Light wind","Cool"], "No rain, light wind, 14 °C."],
  ["morning", "2026-11-27", 96, "07:00-09:00", ["Dry","Light wind","Mild"], "No rain, light wind, 17 °C."],
  ["morning", "2026-11-28", 82, "07:00-09:00", ["Dry","Light wind","A little humid","Mild"], "No rain, light wind, a little humid, 19 °C."],
  ["morning", "2026-11-29", 57, "08:00-10:00", ["Rain likely","Light wind","Humid","Mild"], "Rain likely (53%), light wind, humid, 17 °C."],
  ["morning", "2026-11-30", 44, "08:00-10:00", ["Rain likely","Light wind","A little humid","Cool"], "Rain likely (68%), light wind, a little humid, 16 °C."],
  ["morning", "2026-12-01", 72, "07:00-09:00", ["Dry","Breezy","Gusty","Cool"], "No rain, breezy, 28 km/h, gusts to 49 km/h, 11 °C."],
  ["midday", "2026-11-26", 98, "11:00-13:00", ["Dry","Light wind","Mild"], "No rain, light wind, 16 °C."],
  ["midday", "2026-11-27", 85, "13:00-15:00", ["Dry","Light wind","A little humid","Mild"], "No rain, light wind, a little humid, 20 °C."],
  ["midday", "2026-11-28", 80, "11:00-13:00", ["Dry","Light wind","Humid","Mild"], "No rain, light wind, humid, 18 °C."],
  ["midday", "2026-11-29", 64, "13:00-15:00", ["Rain possible","Light wind","Humid","Mild"], "Rain possible (38%), light wind, humid, 19 °C."],
  ["midday", "2026-11-30", 65, "11:00-13:00", ["Rain likely","Light wind","Mild"], "Rain likely (59%), light wind, 17 °C."],
  ["midday", "2026-12-01", 58, "11:00-13:00", ["Dry","Windy","Gusty","Cool"], "No rain, windy, 31 km/h, gusts to 59 km/h, 13 °C."],
  ["evening", "2026-11-26", 97, "18:00-20:00", ["Dry","Light wind","Mild"], "No rain, light wind, 17 °C."],
  ["evening", "2026-11-27", 88, "18:00-20:00", ["Dry","Light wind","Mild"], "No rain, light wind, 19 °C."],
  ["evening", "2026-11-28", 82, "18:00-20:00", ["Dry","Light wind","Humid","Mild"], "No rain, light wind, humid, 18 °C."],
  ["evening", "2026-11-29", 59, "16:00-18:00", ["Rain possible","Breezy","Humid","Mild"], "Rain possible (49%), breezy, 16 km/h, humid, 19 °C."],
  ["evening", "2026-11-30", 62, "18:00-20:00", ["Rain possible","Breezy","Gusty","Cool"], "Rain possible (40%), breezy, 26 km/h, gusts to 47 km/h, 16 °C."],
  ["evening", "2026-12-01", 54, "16:00-18:00", ["Dry","Windy","Gusty","Cool"], "No rain, windy, 32 km/h, gusts to 58 km/h, 12 °C."],
  ["any", "2026-11-26", 100, "07:00-09:00", ["Dry","Light wind","Cool"], "No rain, light wind, 14 °C."],
  ["any", "2026-11-27", 96, "07:00-09:00", ["Dry","Light wind","Mild"], "No rain, light wind, 17 °C."],
  ["any", "2026-11-28", 82, "07:00-09:00", ["Dry","Light wind","A little humid","Mild"], "No rain, light wind, a little humid, 19 °C."],
  ["any", "2026-11-29", 64, "13:00-15:00", ["Rain possible","Light wind","Humid","Mild"], "Rain possible (38%), light wind, humid, 19 °C."],
  ["any", "2026-11-30", 65, "11:00-13:00", ["Rain likely","Light wind","Mild"], "Rain likely (59%), light wind, 17 °C."],
  ["any", "2026-12-01", 72, "07:00-09:00", ["Dry","Breezy","Gusty","Cool"], "No rain, breezy, 28 km/h, gusts to 49 km/h, 11 °C."],
]

describe('every card of the design', () => {
  it.each(DESIGN)('%s %s: %i at %s', (w, date, score, run, chips, sentence) => {
    const d = day(w, date)
    expect(d.score).toBe(score)
    expect(`${d.start}-${d.end}`).toBe(run)
    expect(d.sentence).toBe(sentence)
    expect(d.chips).toEqual(chips)
  })

  it('leaves today out at 22:45, and lists the six days after it', () => {
    expect(days('any').map((d) => d.date)).toEqual(['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01'])
  })
})

describe('the summary', () => {
  it.each([
    ['morning', 'Thursday 26, 07:00–09:00: no rain, light wind, 14 °C.', 'Avoid: Monday 30. Rain likely (68%), light wind, a little humid, 16 °C.'],
    ['midday', 'Thursday 26, 11:00–13:00: no rain, light wind, 16 °C.', 'Weakest: Tuesday 1. No rain, windy, 31 km/h, gusts to 59 km/h, 13 °C.'],
    // As in the design, plus "in the dark": sunset on the 26th is at 16:55.
    ['evening', 'Thursday 26, 18:00–20:00, in the dark: no rain, light wind, 17 °C.', 'Weakest: Tuesday 1. No rain, windy, 32 km/h, gusts to 58 km/h, 12 °C.'],
    ['any', 'Thursday 26, 07:00–09:00: no rain, light wind, 14 °C.', 'Weakest: Sunday 29. Rain possible (38%), light wind, humid, 19 °C.'],
  ] as [RunWindow, string, string][])('%s', (w, sub, avoid) => {
    expect(runSummary(days(w))).toEqual({ anyGood: true, head: 'Best days to run: Thursday 26 and Friday 27.', sub, avoid })
  })

  it('one Good day, none, or no run left', () => {
    const d = day('morning', '2026-11-26')
    const ok = { ...d, date: '2026-11-27', score: 60, band: 'ok' as const }
    expect(runSummary([d, ok]).head).toBe('Best day to run: Thursday 26.')
    expect(runSummary([ok])).toMatchObject({ anyGood: false, head: 'No day reaches Good.', avoid: null })
    expect(runSummary([])).toEqual({ anyGood: false, head: 'No run left in this time.', sub: null, avoid: null })
  })
})

describe('dark', () => {
  it('a run after sunset is dark, one after sunrise is not', () => {
    // Sunset on the 26th is 16:55, sunrise on 1 December 07:04.
    expect(day('evening', '2026-11-26')).toMatchObject({ start: '18:00', dark: true })
    expect(day('morning', '2026-11-26').dark).toBe(false)
    expect(day('morning', '2026-12-01')).toMatchObject({ start: '07:00', dark: false })
  })

  it('an hour whose middle is past sunset makes the run dark', () => {
    const daylight = { time: ['2026-11-26'], sunrise: ['2026-11-26T06:59'], sunset: ['2026-11-26T16:55'] }
    const at = (time: string) => hour({ time })
    const run = runDays([at('2026-11-26T16:00'), at('2026-11-26T17:00')], daylight, 'evening', '2026-11-26T08:00')
    expect(run[0]).toMatchObject({ start: '16:00', dark: true })
  })
})

describe('one hour', () => {
  it('starts at 100 and loses points as the table says', () => {
    expect(hourScore(hour())).toBe(100)
    expect(pointsOff(hour({ rainChance: 50 }))).toBeCloseTo(24)
    expect(pointsOff(hour({ rainChance: 60 }))).toBeCloseTo(36)
    expect(pointsOff(hour({ rain: 0.6 }))).toBe(20)
    expect(pointsOff(hour({ wind: 30 }))).toBeCloseTo(22.5)
    expect(pointsOff(hour({ wind: 32 }))).toBeCloseTo(28.5)
    expect(pointsOff(hour({ gust: 45 }))).toBe(5)
    expect(pointsOff(hour({ temp: 18 }))).toBe(8)
    expect(pointsOff(hour({ temp: 6 }))).toBe(6)
    expect(pointsOff(hour({ dew: 16 }))).toBe(16)
    expect(pointsOff(hour({ dew: 17 }))).toBe(24)
  })

  it('never goes under 0', () => {
    expect(hourScore(hour({ rainChance: 100, rain: 5, wind: 60, temp: 35, dew: 25 }))).toBe(0)
  })
})

describe('words beyond the design', () => {
  it('cold, warm, hot, very humid and windy', () => {
    expect(describeRun(hour({ temp: 6 }), hour({ temp: 7 })).chips).toContain('Cold')
    expect(describeRun(hour({ temp: 24 }), hour({ temp: 25 })).chips).toContain('Warm')
    expect(describeRun(hour({ temp: 30 }), hour({ temp: 31 })).chips).toContain('Hot')
    expect(describeRun(hour({ dew: 17 }), hour()).sentence).toBe('No rain, light wind, very humid, 12 °C.')
    expect(describeRun(hour({ wind: 31, gust: 50 }), hour()).sentence).toBe('No rain, windy, 31 km/h, gusts to 50 km/h, 12 °C.')
  })

  it('rain over 0.5 mm is never "no rain", whatever the chance', () => {
    expect(describeRun(hour({ rain: 1, rainChance: 10 }), hour()).sentence).toBe('Rain possible (10%), light wind, 12 °C.')
  })
})

describe('bands and rounding', () => {
  it('Good from 75, OK from 50, Poor under 50', () => {
    expect([75, 74, 50, 49].map(bandOf)).toEqual(['good', 'ok', 'ok', 'poor'])
  })

  it('half to even, as the design rounded', () => {
    expect([16.5, 17.5, 13.55, 11.45, 99.5].map(roundHalfEven)).toEqual([16, 18, 14, 11, 100])
  })
})
