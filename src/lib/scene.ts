import type { Mood } from './water'

/**
 * The live scene's pure parts: how the map fills its box, the glow's colour for a temperature, the water's mood for
 * an hour, and the places named on the map.
 */

export interface Frame {
  /** Map units to px. */
  s: number
  /** Where the map's top-left corner lands, px. */
  tx: number
  ty: number
}

/**
 * The scale and offset that cover a `boxW` x `boxH` box with a `mapW` x `mapH` map, no gap at any edge, and put
 * `focus` (map units) at `at` (fractions of the box) as far as the map's edges allow.
 */
export function coverFrame(
  boxW: number,
  boxH: number,
  mapW: number,
  mapH: number,
  focus: [number, number],
  at: [number, number] = [0.45, 0.5],
): Frame {
  const s = Math.max(boxW / mapW, boxH / mapH)
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
  return {
    s,
    tx: clamp(boxW * at[0] - focus[0] * s, boxW - mapW * s, 0),
    ty: clamp(boxH * at[1] - focus[1] * s, boxH - mapH * s, 0),
  }
}

/** The glow's stops, °C to RGB: blue when cold, sea-green when mild, amber when warm, coral when hot. */
const HEAT: [number, [number, number, number]][] = [
  [0, [74, 140, 255]],
  [12, [90, 200, 210]],
  [22, [255, 186, 92]],
  [32, [255, 98, 74]],
]

/** The glow around Kos for a temperature, between the stops; colder or hotter than the ends keeps the end colour. */
export function heatColor(temp: number): [number, number, number] {
  const t = Math.min(HEAT[HEAT.length - 1][0], Math.max(HEAT[0][0], temp))
  let k = 0
  while (k < HEAT.length - 2 && t > HEAT[k + 1][0]) k++
  const [a, ca] = HEAT[k]
  const [b, cb] = HEAT[k + 1]
  const f = (t - a) / (b - a)
  return [0, 1, 2].map((i) => Math.round(ca[i] + (cb[i] - ca[i]) * f)) as [number, number, number]
}

/**
 * The scene's water for an hour: night from sunset to sunrise, rain from 0.2 mm in the hour, else clear. The hourly
 * forecast has no weather code, so cloud is not told apart here.
 */
export function sceneMood(rainMm: number, night: boolean): Mood {
  return night ? 'night' : rainMm >= 0.2 ? 'rain' : 'clear'
}

/**
 * The places named on the map, from the Open-Meteo Geocoding API (2026-11-29). It has no entry for Nisyros, so
 * its name sits on its main town, Mandráki.
 */
export const PLACES: { name: string; latitude: number; longitude: number }[] = [
  { name: 'Bodrum', latitude: 37.03833, longitude: 27.42917 },
  { name: 'Kalymnos', latitude: 36.97582, longitude: 26.98105 },
  { name: 'Pserimos', latitude: 36.9332, longitude: 27.13392 },
  { name: 'Nisyros', latitude: 36.61139, longitude: 27.13333 },
]
