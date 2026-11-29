import { describe, expect, it } from 'vitest'
import { chop, drop, dropsPerSecond, isNight, mmPerHour, moodOf, slopes, step, surface } from './water'

describe('moodOf', () => {
  it.each([
    [0, 'clear'],
    [1, 'clear'],
    [2, 'cloud'],
    [3, 'cloud'],
    [45, 'cloud'],
    [61, 'rain'],
    [81, 'rain'],
    [95, 'rain'],
    [71, 'cloud'],
  ])('code %i is %s', (code, mood) => {
    expect(moodOf(code)).toBe(mood)
  })

  it('night wins over the sky, rain included', () => {
    expect(moodOf(0, true)).toBe('night')
    expect(moodOf(63, true)).toBe('night')
  })
})

describe('isNight', () => {
  // 26 November in Kos: sunrise 06:59, sunset 16:55 (the fixture).
  const night = (now: string) => isNight(now, '2026-11-26T06:59', '2026-11-26T16:55')
  it('from sunset to sunrise', () => {
    expect(night('2026-11-26T06:58')).toBe(true)
    expect(night('2026-11-26T06:59')).toBe(false)
    expect(night('2026-11-26T16:54')).toBe(false)
    expect(night('2026-11-26T16:55')).toBe(true)
    expect(night('2026-11-26T22:45')).toBe(true)
  })
})

describe('rain and wind', () => {
  it('rain over a 15-minute reading as mm an hour', () => {
    expect(mmPerHour(0.2, 900)).toBeCloseTo(0.8)
    expect(mmPerHour(1, 0)).toBe(0)
  })

  it('drops: none when dry, more with more rain, at most 30 a second', () => {
    expect(dropsPerSecond(0)).toBe(0)
    expect(dropsPerSecond(0.5)).toBeCloseTo(5.66, 1)
    expect(dropsPerSecond(7.6)).toBeCloseTo(22.05, 1)
    expect(dropsPerSecond(2.5)).toBeGreaterThan(dropsPerSecond(0.5))
    expect(dropsPerSecond(100)).toBe(30)
  })

  it('chop: none in calm air, more and deeper with more wind', () => {
    expect(chop(1)).toEqual({ perFrame: 0, strength: 0 })
    expect(chop(24).perFrame).toBe(4)
    expect(chop(40).strength).toBeGreaterThan(chop(10).strength)
  })
})

describe('the surface', () => {
  const sum = (a: Float32Array) => a.reduce((t, v) => t + v * v, 0)

  it('a drop is a dent, deepest at its centre and nothing beyond its radius', () => {
    const s = surface(21, 21)
    drop(s, 10, 10, 3, 2)
    expect(s.cur[10 * 21 + 10]).toBeCloseTo(-2)
    expect(s.cur[10 * 21 + 11]).toBeLessThan(0)
    expect(s.cur[10 * 21 + 11]).toBeGreaterThan(-2)
    expect(s.cur[10 * 21 + 14]).toBe(0)
    expect(s.cur[10 * 21 + 9]).toBeCloseTo(s.cur[10 * 21 + 11])
  })

  it('never touches the border', () => {
    const s = surface(10, 10)
    drop(s, 0, 0, 4, 5)
    expect(s.cur[0]).toBe(0)
    expect(s.cur[1]).toBe(0)
    expect(s.cur[11]).not.toBe(0)
  })

  it('a ring travels one cell a step, and fades', () => {
    const s = surface(61, 61)
    drop(s, 30, 30, 1, 4)
    const at = (i: number) => s.cur[30 * 61 + i]
    for (let n = 0; n < 10; n++) step(s)
    expect(at(30 + 10)).not.toBe(0) // reached 10 cells out
    expect(at(30 + 12)).toBe(0) // not yet 12
    const early = sum(s.cur)
    for (let n = 0; n < 300; n++) step(s)
    expect(sum(s.cur)).toBeLessThan(early)
  })

  it('a wall of land stops the ring: nothing gets through, and a drop on land does nothing', () => {
    // A wall down column 20, then open water beyond it.
    const wall = new Uint8Array(41 * 41)
    for (let j = 0; j < 41; j++) wall[j * 41 + 20] = 1
    const s = surface(41, 41, wall)
    drop(s, 10, 20, 2, 4)
    for (let n = 0; n < 40; n++) step(s)
    for (let j = 0; j < 41; j++) for (let i = 20; i < 41; i++) expect(s.cur[j * 41 + i]).toBe(0)
    expect(s.cur.slice(0, 41 * 41).some((v, k) => k % 41 < 20 && v !== 0)).toBe(true)
    const before = [...s.cur]
    drop(s, 20, 20, 0.5, 9)
    expect([...s.cur]).toEqual(before)
  })

  it('slopes: 128 when flat, opposite sides of a dent lean opposite ways', () => {
    const s = surface(9, 9)
    const out = new Uint8Array(9 * 9 * 4)
    slopes(s, out)
    expect([...out.slice(0, 4)]).toEqual([128, 128, 128, 255])
    drop(s, 4, 4, 2, 1)
    slopes(s, out)
    const r = (i: number, j: number) => out[(j * 9 + i) * 4]
    expect(r(3, 4)).toBeGreaterThan(128)
    expect(r(5, 4)).toBeLessThan(128)
  })
})
