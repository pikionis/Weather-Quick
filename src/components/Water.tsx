import { useEffect, useRef } from 'react'
import type { ForecastResponse } from '../lib/openMeteo'
import { chop, dropsPerSecond, isNight, mmPerHour, moodOf, type Mood } from '../lib/water'
import { createWaterGl, grain, PALETTE } from './waterGl'
import { waterDpr } from './waterPreview'

interface Weather {
  drops: number
  wind: number
}

/** The sea floor behind the page: depth gradient, a pool of light and contour lines, for the ripples to bend. */
function paintFloor(c: CanvasRenderingContext2D, w: number, h: number, mood: Mood, dpr: number) {
  const [deep, mid, light] = PALETTE[mood]
  let g = c.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, mid)
  g.addColorStop(1, deep)
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  g = c.createRadialGradient(w * 0.24, h * 0.2, 0, w * 0.24, h * 0.2, Math.max(w, h) * 0.75)
  g.addColorStop(0, `${light}bb`)
  g.addColorStop(0.45, `${light}22`)
  g.addColorStop(1, `${light}00`)
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  c.strokeStyle = 'rgba(255,255,255,0.075)'
  c.lineWidth = 1.2 * dpr
  for (let k = 0; k < 22; k++) {
    c.beginPath()
    for (let x = 0; x <= w; x += 8 * dpr) {
      const t = x / w
      const y = h * (k / 21) + Math.sin(t * 7.5 + k * 0.7) * h * 0.035 + Math.sin(t * 19 + k * 1.3) * h * 0.012
      if (x === 0) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    c.stroke()
  }
  grain(c, w, h)
}

// 4 px cells (5 on a phone), coarser on big screens: at most about 85,000 cells, about 3 ms a frame on a laptop.
const cellFor = (w: number, h: number) => Math.max(w < 700 ? 5 : 4, Math.ceil(Math.sqrt((w * h) / 85_000)))

/** Runs the background water: rain, chop and the pointer. Returns null without WebGL. */
function start(canvas: HTMLCanvasElement, weather: { current: Weather }, first: Mood) {
  const water = createWaterGl(canvas, first, { paint: paintFloor, cell: cellFor, dpr: waterDpr().background })
  if (!water) return null
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  let lastTouch = performance.now()
  const touch = (x: number, y: number, radius: number, strength: number) => {
    const b = canvas.getBoundingClientRect()
    water.drop(x - b.left, y - b.top, radius, strength)
    lastTouch = performance.now()
  }

  let last = performance.now()
  let rainDebt = 0
  let chopDebt = 0
  let frameId = 0
  const frame = (t: number) => {
    const dt = Math.min(0.05, (t - last) / 1000)
    last = t
    const { drops, wind } = weather.current
    const c = chop(wind)
    const { width: w, height: h } = water
    if (!reduce) {
      rainDebt += drops * dt
      for (; rainDebt >= 1; rainDebt--) water.drop(Math.random() * w, Math.random() * h, 1.5 + Math.random() * 1.8, 2.4 + Math.random() * 1.6)
      chopDebt += c.perFrame * dt * 60
      for (; chopDebt >= 1; chopDebt--) water.drop(Math.random() * w, Math.random() * h, 1.2, c.strength)
    }
    // Still water with nothing falling on it: keep the last picture and save the work.
    water.frame(t, (!reduce && (drops > 0 || c.perFrame > 0)) || t - lastTouch < 12000)
    frameId = requestAnimationFrame(frame)
  }

  let lastMove = 0
  const onMove = (e: PointerEvent) => {
    if (e.timeStamp - lastMove < 16) return
    lastMove = e.timeStamp
    touch(e.clientX, e.clientY, 2.6, e.pointerType === 'mouse' ? 1.2 : 2)
  }
  // A tap on the open water makes a ring; a tap on a box or a control does not.
  const onDown = (e: PointerEvent) => {
    if ((e.target as Element).closest('.card, .tile, .instrument, .past, .sidebar, button, a, input, label, [role="slider"]')) return
    touch(e.clientX, e.clientY, 5, 7)
  }
  let resizeTimer = 0
  const onResize = () => {
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(() => water.resize(), 150)
  }
  const onLost = (e: Event) => {
    e.preventDefault()
    cancelAnimationFrame(frameId)
    canvas.hidden = true
  }
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerdown', onDown, { passive: true })
  window.addEventListener('resize', onResize)
  canvas.addEventListener('webglcontextlost', onLost)
  if (!reduce) touch(canvas.clientWidth * 0.3, canvas.clientHeight * 0.35, 6, 8)
  frameId = requestAnimationFrame(frame)

  return {
    setMood: (next: Mood) => water.setMood(next),
    stop() {
      cancelAnimationFrame(frameId)
      window.clearTimeout(resizeTimer)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', onResize)
      canvas.removeEventListener('webglcontextlost', onLost)
    },
  }
}

/**
 * The water behind the dashboard. The rain of the current reading falls on it as drops, its wind makes chop, and its
 * sky sets the colour, night from sunset to sunrise; the pointer leaves a trail. Loaded after the page. Without WebGL,
 * the page's gradient stays.
 */
export default function Water({ latest }: { latest: ForecastResponse | null }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<ReturnType<typeof start>>(null)
  const weather = useRef<Weather>({ drops: 0, wind: 0 })
  const current = latest?.current ?? null
  // Today's sunrise and sunset, from the daily block (local dates sort as strings).
  const today = latest ? latest.daily.time.indexOf(current!.time.slice(0, 10)) : -1
  const night = latest !== null && today >= 0 && isNight(current!.time, latest.daily.sunrise[today], latest.daily.sunset[today])
  const mood = current ? moodOf(current.weather_code, night) : 'cloud'
  const drops = current ? dropsPerSecond(mmPerHour(current.precipitation, current.interval)) : 0
  const wind = current?.wind_speed_10m ?? 0

  useEffect(() => {
    weather.current = { drops, wind }
  }, [drops, wind])

  useEffect(() => {
    if (!canvas.current) return
    const e = start(canvas.current, weather, mood)
    engine.current = e
    if (!e) canvas.current.hidden = true
    return () => e?.stop()
    // The engine starts once; mood changes go through setMood below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    engine.current?.setMood(mood)
  }, [mood])

  return <canvas ref={canvas} className="water" aria-hidden="true" />
}
