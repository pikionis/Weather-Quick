import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { KOS } from '../lib/location'
import { coverFrame, heatColor, PLACES, sceneMood, type Frame } from '../lib/scene'
import type { Mood } from '../lib/water'
import { MAP, mapPoint } from './kosMap'
import type { Layers } from './layers'
import { createWaterGl, grain, PALETTE, type WaterGl } from './waterGl'
import { waterDpr } from './waterPreview'

export interface Moment {
  temp: number
  wind: number
  /** Where the wind comes from, degrees. */
  windDir: number
  /** mm in the hour. */
  rain: number
  night: boolean
}

interface Props {
  moment: Moment
  layers: Layers
  /** "11 km/h from E, gusts 21 · 0.0 mm/h, dry · 18.7 °C", shown on glass at the bottom. */
  reading: string
  /** The sea and the air start only once this is true: after the page has loaded. The land shows from the start. */
  motion: boolean
}

const KOS_AT = mapPoint(KOS.longitude, KOS.latitude)
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Kos from above (docs/design/live-scene.html): the page's water as the sea, with the coast as a wall the ripples
 * reflect from; dark land with a lit coastline; wind as swaying lines; rain as streaks that ring the sea; the
 * temperature as a glow around Kos. One reading covers the frame. Stops when off screen.
 */
export default function KosScene({ moment, layers, reading, motion }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const waterCanvas = useRef<HTMLCanvasElement>(null)
  const airCanvas = useRef<HTMLCanvasElement>(null)
  const [frame, setFrame] = useState<Frame | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const frameRef = useRef<Frame | null>(null)
  const live = useRef({ moment, layers })
  useLayoutEffect(() => {
    live.current = { moment, layers }
  })
  const mood: Mood = sceneMood(moment.rain, moment.night)

  // The frame follows the box's size: the map covers it, centred on Kos.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      const f = coverFrame(w, h, MAP.width, MAP.height, KOS_AT)
      frameRef.current = f
      setFrame(f)
      setSize({ w, h })
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  // The water and the air: one loop, paused off screen.
  const water = useRef<WaterGl | null>(null)
  useEffect(() => {
    const wc = waterCanvas.current
    const ac = airCanvas.current
    const el = box.current
    if (!motion || !wc || !ac || !el) return
    const land = new Path2D(MAP.land)
    const reduce = reducedMotion()
    const engine = createWaterGl(wc, mood, {
      cell: (w) => (w < 700 ? 4 : 3),
      dpr: waterDpr().scene,
      paint: (c, w, h, m, dpr) => paintSea(c, w, h, m, dpr, frameRef.current, land),
      wall: (gw, gh, cell) => landCells(gw, gh, cell, frameRef.current, land),
    })
    water.current = engine
    if (!engine) wc.hidden = true

    const air = ac.getContext('2d')
    const dpr = waterDpr().scene ?? Math.min(2, window.devicePixelRatio || 1)
    let lines: Line[] = []
    let streaks: { x: number; y: number; age: number }[] = []
    let visible = true
    let raf = 0
    let last = performance.now()
    let still = '' // under reduced motion, what the still picture shows
    const sizeAir = () => {
      ac.width = Math.round(ac.clientWidth * dpr)
      ac.height = Math.round(ac.clientHeight * dpr)
      lines = []
    }
    sizeAir()

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      if (!visible || !air) return
      const { moment: m, layers: l } = live.current
      if (reduce) {
        const key = `${l.wind}|${Math.round(m.wind)}|${Math.round(m.windDir)}|${ac.width}`
        if (key !== still) {
          still = key
          air.clearRect(0, 0, ac.width, ac.height)
          if (l.wind) drawStillWind(air, ac.width, ac.height, m, dpr)
        }
        engine?.frame(t, false)
        return
      }
      lines = drawWind(air, ac.width, ac.height, l.wind ? m : null, lines, dt, dpr)
      // Rain: a streak falls for a moment, then rings the sea where it lands.
      const rate = l.rain && m.rain > 0 ? Math.min(40, 9 * Math.sqrt(m.rain)) : 0
      for (let n = rate * dt + Math.random(); n >= 1; n--) streaks.push({ x: Math.random() * ac.width, y: Math.random() * ac.height, age: 0 })
      streaks = drawRain(air, streaks, m, dt, dpr, (x, y) => engine?.drop(x / dpr, y / dpr, 2.2, 3))
      // The wind's chop on the scene's sea.
      if (engine) {
        for (let n = (m.wind / 50) * dt * 60; n > Math.random(); n--) engine.drop(Math.random() * engine.width, Math.random() * engine.height, 1.2, 0.04 + m.wind / 300)
        engine.frame(t, true)
      }
    }
    raf = requestAnimationFrame(loop)

    const seen = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
    seen.observe(el)
    const resized = new ResizeObserver(() => {
      engine?.resize()
      sizeAir()
      still = ''
    })
    resized.observe(el)
    const at = (e: PointerEvent) => {
      const b = el.getBoundingClientRect()
      return [e.clientX - b.left, e.clientY - b.top] as const
    }
    const onMove = (e: PointerEvent) => engine?.drop(...at(e), 2.4, 1.2)
    const onDown = (e: PointerEvent) => engine?.drop(...at(e), 5, 6)
    el.addEventListener('pointermove', onMove, { passive: true })
    el.addEventListener('pointerdown', onDown, { passive: true })
    const onLost = (e: Event) => {
      e.preventDefault()
      wc.hidden = true
    }
    wc.addEventListener('webglcontextlost', onLost)
    return () => {
      cancelAnimationFrame(raf)
      seen.disconnect()
      resized.disconnect()
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
      wc.removeEventListener('webglcontextlost', onLost)
      water.current = null
    }
    // The engine starts once, when motion comes; the moment and the mood reach it through refs and setMood.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion])

  useEffect(() => {
    water.current?.setMood(mood)
  }, [mood])

  const [kx, ky] = frame ? [frame.tx + KOS_AT[0] * frame.s, frame.ty + KOS_AT[1] * frame.s] : [0, 0]
  const [r, g, b] = heatColor(moment.temp)
  const glow = `${r},${g},${b}`

  return (
    <div ref={box} className={moment.night ? 'scene night' : 'scene'}>
      <canvas ref={waterCanvas} aria-hidden="true" />
      {frame && (
        <svg viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden="true">
          <defs>
            <linearGradient id="scene-land" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="land-top" />
              <stop offset="1" className="land-bottom" />
            </linearGradient>
            <radialGradient id="scene-warm" cx={KOS_AT[0]} cy={KOS_AT[1]} r="150" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor={`rgb(${glow})`} stopOpacity="0.55" />
              <stop offset="1" stopColor={`rgb(${glow})`} stopOpacity="0" />
            </radialGradient>
            <clipPath id="scene-landclip">
              <path d={MAP.land} />
            </clipPath>
          </defs>
          <g transform={`translate(${frame.tx} ${frame.ty}) scale(${frame.s})`}>
            <path d={MAP.land} fill="url(#scene-land)" />
            {layers.temp && (
              <rect x={KOS_AT[0] - 200} y={KOS_AT[1] - 200} width="400" height="400" fill="url(#scene-warm)" clipPath="url(#scene-landclip)" className="warm" />
            )}
            <path d={MAP.land} className="coast-glow" vectorEffect="non-scaling-stroke" />
            <path d={MAP.land} className="coast" vectorEffect="non-scaling-stroke" />
          </g>
          {PLACES.map((p) => {
            const [x, y] = mapPoint(p.longitude, p.latitude)
            const [sx, sy] = [frame.tx + x * frame.s, frame.ty + y * frame.s]
            // A place just past the top or bottom edge (Bodrum, on a wide screen) is named at the edge, over its land.
            if (sx < 30 || sx > size.w - 30 || sy < -40 || sy > size.h + 40) return null
            return (
              <text key={p.name} x={sx} y={Math.min(size.h - 12, Math.max(20, sy))} textAnchor="middle" className="place">
                {p.name}
              </text>
            )
          })}
        </svg>
      )}
      <canvas ref={airCanvas} aria-hidden="true" />
      <div className="vignette" />
      {frame && (
        <div className="town" style={{ left: kx, top: ky }}>
          <span className="town-dot" style={{ boxShadow: layers.temp ? `0 0 22px 8px rgba(${glow},0.5)` : undefined }} />
          <span className="town-tag">
            Kos<span>{moment.temp.toFixed(1)} °C</span>
          </span>
        </div>
      )}
      <p className="scene-reading">{reading}</p>
    </div>
  )
}

/** The sea floor: deep water, a pool of light, and pale shallows along every coast for the ripples to bend. */
function paintSea(c: CanvasRenderingContext2D, w: number, h: number, mood: Mood, dpr: number, frame: Frame | null, land: Path2D) {
  const [deep, mid, light] = PALETTE[mood]
  let g = c.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, mid)
  g.addColorStop(1, deep)
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  g = c.createRadialGradient(w * 0.7, h * 0.15, 0, w * 0.7, h * 0.15, Math.max(w, h) * 0.8)
  g.addColorStop(0, `${light}99`)
  g.addColorStop(0.5, `${light}1a`)
  g.addColorStop(1, `${light}00`)
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  if (frame) {
    c.save()
    c.setTransform(frame.s * dpr, 0, 0, frame.s * dpr, frame.tx * dpr, frame.ty * dpr)
    c.lineJoin = 'round'
    c.filter = `blur(${10 * dpr}px)`
    c.strokeStyle = `${light}66`
    c.lineWidth = 26 / frame.s
    c.stroke(land)
    c.filter = `blur(${4 * dpr}px)`
    c.strokeStyle = `${light}55`
    c.lineWidth = 8 / frame.s
    c.stroke(land)
    c.restore()
  }
  c.strokeStyle = 'rgba(255,255,255,0.05)'
  c.lineWidth = dpr
  for (let k = 0; k < 16; k++) {
    c.beginPath()
    for (let x = 0; x <= w; x += 10 * dpr) {
      const y = h * (k / 15) + Math.sin((x / w) * 7 + k) * h * 0.03
      if (x === 0) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    c.stroke()
  }
  grain(c, w, h)
}

/** The land as a wall for the waves: the map drawn at the grid's size, a cell of land wherever it is mostly covered. */
function landCells(gw: number, gh: number, cell: number, frame: Frame | null, land: Path2D): Uint8Array {
  const wall = new Uint8Array(gw * gh)
  if (!frame) return wall
  const m = document.createElement('canvas')
  m.width = gw
  m.height = gh
  const c = m.getContext('2d', { willReadFrequently: true })
  if (!c) return wall
  c.setTransform(frame.s / cell, 0, 0, frame.s / cell, frame.tx / cell, frame.ty / cell)
  c.fill(land)
  const px = c.getImageData(0, 0, gw, gh).data
  for (let i = 0; i < gw * gh; i++) wall[i] = px[i * 4 + 3] > 100 ? 1 : 0
  return wall
}

interface Line {
  x: number
  y: number
  age: number
  life: number
  k: number
  phase: number
}

/**
 * Wind as lines that drift where the wind blows to, as fast as it blows, and sway a little across their path, so
 * they read as a flow and never as rain. `m` null clears them (the Wind layer is off).
 */
function drawWind(c: CanvasRenderingContext2D, w: number, h: number, m: Moment | null, lines: Line[], dt: number, dpr: number): Line[] {
  c.globalCompositeOperation = 'destination-out'
  c.fillStyle = 'rgba(0,0,0,0.12)'
  c.fillRect(0, 0, w, h)
  c.globalCompositeOperation = 'source-over'
  if (!m) return []
  const to = ((m.windDir + 180) * Math.PI) / 180
  const speed = Math.max(0.2, m.wind * 0.07) * dpr * dt * 60
  const ux = Math.sin(to)
  const uy = -Math.cos(to)
  const want = Math.round((w * h) / (2200 * dpr * dpr))
  const spawn = (): Line => ({ x: Math.random() * w, y: Math.random() * h, age: 0, life: 50 + Math.random() * 90, k: 0.75 + Math.random() * 0.5, phase: Math.random() * 6.28 })
  while (lines.length < want) lines.push(spawn())
  lines.length = want
  c.lineCap = 'round'
  c.lineWidth = 0.9 * dpr
  for (const p of lines) {
    const sway = Math.sin(p.age * 0.09 + p.phase) * 0.55 * dpr
    const nx = p.x + ux * speed * p.k - uy * sway
    const ny = p.y + uy * speed * p.k + ux * sway
    c.strokeStyle = `rgba(190,226,255,${(Math.sin((Math.PI * p.age) / p.life) * 0.38).toFixed(3)})`
    c.beginPath()
    c.moveTo(p.x, p.y)
    c.lineTo(nx, ny)
    c.stroke()
    p.x = nx
    p.y = ny
    p.age++
    if (p.age > p.life || nx < 0 || nx > w || ny < 0 || ny > h) Object.assign(p, spawn())
  }
  return lines
}

/** Under reduced motion: short still arrows on a grid, pointing where the wind blows to. */
function drawStillWind(c: CanvasRenderingContext2D, w: number, h: number, m: Moment, dpr: number) {
  const to = ((m.windDir + 180) * Math.PI) / 180
  const [ux, uy] = [Math.sin(to), -Math.cos(to)]
  c.strokeStyle = 'rgba(190,226,255,0.5)'
  c.lineWidth = 1.2 * dpr
  for (let x = 40 * dpr; x < w; x += 80 * dpr)
    for (let y = 40 * dpr; y < h; y += 80 * dpr) {
      const [ex, ey] = [x + ux * 14 * dpr, y + uy * 14 * dpr]
      c.beginPath()
      c.moveTo(x - ux * 14 * dpr, y - uy * 14 * dpr)
      c.lineTo(ex, ey)
      c.lineTo(ex - (ux * 6 - uy * 4) * dpr, ey - (uy * 6 + ux * 4) * dpr)
      c.stroke()
    }
}

/** Rain streaks, slanted by the wind; each calls `land` where it hits the sea. Returns the ones still falling. */
function drawRain(
  c: CanvasRenderingContext2D,
  streaks: { x: number; y: number; age: number }[],
  m: Moment,
  dt: number,
  dpr: number,
  land: (x: number, y: number) => void,
) {
  const to = ((m.windDir + 180) * Math.PI) / 180
  const lean = Math.sin(to) * Math.min(1, m.wind / 40) * 0.45
  c.strokeStyle = 'rgba(236,246,255,0.95)'
  c.lineWidth = 1.4 * dpr
  return streaks.filter((s) => {
    s.age += dt
    const fall = Math.min(1, s.age / 0.1)
    const len = 16 * dpr
    const y = s.y - (1 - fall) * 50 * dpr
    c.beginPath()
    c.moveTo(s.x - lean * len, y - len)
    c.lineTo(s.x, y)
    c.stroke()
    if (fall < 1) return true
    land(s.x, s.y)
    return false
  })
}
