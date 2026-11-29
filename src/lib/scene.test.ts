import { describe, expect, it } from 'vitest'
import { coverFrame, heatColor, sceneMood } from './scene'

describe('coverFrame', () => {
  it('covers a wide box: the map is scaled to its width and leaves no gap', () => {
    const f = coverFrame(1100, 440, 800, 722, [389, 341])
    expect(f.s).toBeCloseTo(1100 / 800)
    expect(f.tx).toBeLessThanOrEqual(0)
    expect(f.tx + 800 * f.s).toBeGreaterThanOrEqual(1100 - 1e-9)
    expect(f.ty).toBeLessThanOrEqual(0)
    expect(f.ty + 722 * f.s).toBeGreaterThanOrEqual(440 - 1e-9)
  })

  it('puts the focus at the asked place when the map has room', () => {
    const f = coverFrame(1100, 440, 800, 722, [389, 341], [0.45, 0.5])
    // Across, the map is exactly as wide as the box, so it cannot move; down, Kos lands in the middle.
    expect(f.tx).toBe(0)
    expect(f.ty + 341 * f.s).toBeCloseTo(220)
  })

  it('stops at the map edge rather than show a gap', () => {
    const f = coverFrame(400, 400, 800, 722, [10, 10])
    expect(f.tx).toBe(0)
    expect(f.ty).toBe(0)
    const g = coverFrame(400, 400, 800, 722, [790, 712])
    expect(g.tx + 800 * g.s).toBeCloseTo(400)
    expect(g.ty + 722 * g.s).toBeCloseTo(400)
  })
})

describe('heatColor', () => {
  it('hits each stop and stays at the ends', () => {
    expect(heatColor(0)).toEqual([74, 140, 255])
    expect(heatColor(12)).toEqual([90, 200, 210])
    expect(heatColor(22)).toEqual([255, 186, 92])
    expect(heatColor(32)).toEqual([255, 98, 74])
    expect(heatColor(-8)).toEqual(heatColor(0))
    expect(heatColor(40)).toEqual(heatColor(32))
  })

  it('blends between two stops', () => {
    expect(heatColor(17)).toEqual([173, 193, 151])
  })
})

describe('sceneMood', () => {
  it('night first, then rain from 0.2 mm, else clear', () => {
    expect(sceneMood(5, true)).toBe('night')
    expect(sceneMood(0.2, false)).toBe('rain')
    expect(sceneMood(0.1, false)).toBe('clear')
  })
})
