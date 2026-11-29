import type { LocalDateTime } from './openMeteo'

/**
 * The water behind the dashboard: a height field that follows the wave equation on a coarse grid, and how the
 * weather of now moves it. Pure logic; the Water component turns the slopes into light.
 */

/** The water's colour, from the sky of now, or night. */
export type Mood = 'clear' | 'cloud' | 'rain' | 'night'

/** From sunset to sunrise, by the place's local times ("2026-11-26T16:55"), which sort as strings. */
export function isNight(now: LocalDateTime, sunrise: LocalDateTime, sunset: LocalDateTime): boolean {
  return now < sunrise || now >= sunset
}

/**
 * The mood: night from sunset to sunrise, whatever the sky (the rain still falls as drops). By day, from the WMO
 * weather code: clear for 0 and 1; rain for drizzle, rain, showers and storms; cloud for the rest (cloud, fog, snow).
 */
export function moodOf(code: number, night = false): Mood {
  if (night) return 'night'
  if (code <= 1) return 'clear'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain'
  return 'cloud'
}

/** The current reading gives rain over its interval (`current.precipitation`, mm in `current.interval` seconds); this is mm an hour. */
export function mmPerHour(mm: number, intervalSeconds: number): number {
  return intervalSeconds > 0 ? (mm * 3600) / intervalSeconds : 0
}

/** Drops a second over the whole page: none when dry, about 6 at 0.5 mm/h, 13 at 2.5 (light), 22 at 7.6 (moderate), at most 30. */
export function dropsPerSecond(mmh: number): number {
  return mmh > 0 ? Math.min(30, 8 * Math.sqrt(mmh)) : 0
}

/** Small random dents a frame for the wind, and how deep: none in calm air (under 2 km/h), 4 a frame at 24 km/h. */
export function chop(windKmh: number): { perFrame: number; strength: number } {
  return windKmh < 2 ? { perFrame: 0, strength: 0 } : { perFrame: windKmh / 6, strength: 0.05 + windKmh / 260 }
}

export interface Surface {
  w: number
  h: number
  /** Height now and one step ago, row by row. The border cells stay at rest. */
  cur: Float32Array
  prev: Float32Array
  /** 1 for a cell of land: it stays at rest, so the ripples stop and reflect at the coast. */
  wall: Uint8Array | null
}

export function surface(w: number, h: number, wall: Uint8Array | null = null): Surface {
  return { w, h, cur: new Float32Array(w * h), prev: new Float32Array(w * h), wall }
}

/** A drop at (x, y), in cells: a smooth dent `radius` cells wide and `strength` deep at its centre. */
export function drop(s: Surface, x: number, y: number, radius: number, strength: number): void {
  const r = Math.max(1, radius)
  for (let j = Math.max(1, Math.floor(y - r)); j <= Math.min(s.h - 2, Math.ceil(y + r)); j++) {
    for (let i = Math.max(1, Math.floor(x - r)); i <= Math.min(s.w - 2, Math.ceil(x + r)); i++) {
      const d = Math.hypot(i - x, j - y)
      if (d <= r && !s.wall?.[j * s.w + i]) s.cur[j * s.w + i] -= strength * 0.5 * (1 + Math.cos((Math.PI * d) / r))
    }
  }
}

/** One step of the wave equation; `damping` takes a little energy each step, so the rings fade. */
export function step(s: Surface, damping = 0.985): void {
  const { w, h, cur, prev, wall } = s
  for (let j = 1; j < h - 1; j++) {
    let k = j * w + 1
    for (let i = 1; i < w - 1; i++, k++) {
      prev[k] = wall?.[k] ? 0 : ((cur[k - 1] + cur[k + 1] + cur[k - w] + cur[k + w]) * 0.5 - prev[k]) * damping
    }
  }
  s.cur = prev
  s.prev = cur
}

/** The slopes and height as bytes (RGBA, 128 = flat), for the shader: R the slope across, G down, B the height. */
export function slopes(s: Surface, out: Uint8Array, gain = 40): void {
  const { w, h, cur } = s
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(128 + v)))
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = j * w + i
      const o = k * 4
      out[o] = byte((cur[i > 0 ? k - 1 : k] - cur[i < w - 1 ? k + 1 : k]) * gain)
      out[o + 1] = byte((cur[j > 0 ? k - w : k] - cur[j < h - 1 ? k + w : k]) * gain)
      out[o + 2] = byte(cur[k] * gain * 0.5)
      out[o + 3] = 255
    }
  }
}
