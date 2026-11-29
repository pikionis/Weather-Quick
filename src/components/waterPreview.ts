/**
 * PREVIEW ONLY, not for main: `?water=` sets how many canvas px the water draws per css px, so the options can be
 * compared on a phone. "screen" is the page as it is on main: the screen's ratio, at most 2, for both waters.
 */
export const WATER_OPTIONS = ['0.5', '0.75', '1', 'screen'] as const
export type WaterOption = (typeof WATER_OPTIONS)[number]
export const DEFAULT_WATER: WaterOption = '0.5'

export function waterOption(): WaterOption {
  const v = new URLSearchParams(window.location.search).get('water') ?? ''
  return (WATER_OPTIONS as readonly string[]).includes(v) ? (v as WaterOption) : DEFAULT_WATER
}

/** Pixel ratio of the background water and of the live scene (its sea and its air); undefined keeps the screen's. */
export function waterDpr(): { background?: number; scene?: number } {
  const o = waterOption()
  return o === 'screen' ? {} : { background: Number(o), scene: Number(o) }
}
