import { useEffect, useRef } from 'react'
import type { ForecastResponse } from '../lib/openMeteo'
import { chop, drop, dropsPerSecond, isNight, mmPerHour, moodOf, slopes, step, surface, type Mood, type Surface } from '../lib/water'

/** Deep, mid and light water for each mood (docs/design/water-ripples.html). */
const PALETTE: Record<Mood, [string, string, string]> = {
  clear: ['#021a2c', '#075476', '#33b3c4'],
  cloud: ['#06131d', '#1c3b50', '#5d8799'],
  rain: ['#02070c', '#0f2533', '#3a6274'],
  night: ['#010811', '#0a2238', '#4b84b0'],
}

interface Weather {
  drops: number
  wind: number
}

const VERTEX = `
attribute vec2 p; varying vec2 v;
void main() { v = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`

// Refraction (the floor shifts under a slope) and light (a soft diffuse term and a sharp highlight).
const FRAGMENT = `
precision mediump float;
varying vec2 v;
uniform sampler2D uN, uA, uB;
uniform float uMix;
void main() {
  vec3 n = texture2D(uN, v).rgb - 0.5;
  vec2 uv = v + n.xy * 0.07;
  vec3 bg = mix(texture2D(uA, uv).rgb, texture2D(uB, uv).rgb, uMix);
  vec3 nrm = normalize(vec3(n.xy * 3.2, 1.0));
  vec3 L = normalize(vec3(-0.45, -0.55, 0.7));
  float spec = pow(max(reflect(-L, nrm).z, 0.0), 70.0);
  gl_FragColor = vec4(bg * (0.74 + 0.38 * dot(nrm, L)) + vec3(0.78, 0.92, 1.0) * spec * 0.75, 1.0);
}`

/** The sea floor: depth gradient, a pool of light and contour lines, for the ripples to bend. */
function paintFloor(paper: HTMLCanvasElement, w: number, h: number, mood: Mood, dpr: number) {
  paper.width = w
  paper.height = h
  const c = paper.getContext('2d')
  if (!c) return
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
  // Fine grain, so the gradients do not band.
  const img = c.getImageData(0, 0, w, h)
  const px = img.data
  for (let i = 0; i < px.length; i += 4) {
    const n = (Math.random() - 0.5) * 6
    px[i] += n
    px[i + 1] += n
    px[i + 2] += n
  }
  c.putImageData(img, 0, 0)
}

/** Sets up WebGL on the canvas and runs the water. Returns null without WebGL. */
function start(canvas: HTMLCanvasElement, weather: { current: Weather }, first: Mood) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false })
  if (!gl) return null
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const dpr = Math.min(2, window.devicePixelRatio || 1)

  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    return s
  }
  const prog = gl.createProgram()!
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'p')
  gl.enableVertexAttribArray(loc)
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

  const texture = (unit: number) => {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v)
    return t
  }
  // Unit 0: the slopes. Units 1 and 2: two floors, so a change of mood fades from one to the other.
  texture(0)
  texture(1)
  texture(2)
  gl.uniform1i(gl.getUniformLocation(prog, 'uN'), 0)
  const uA = gl.getUniformLocation(prog, 'uA')
  const uB = gl.getUniformLocation(prog, 'uB')
  const uMix = gl.getUniformLocation(prog, 'uMix')

  const paper = document.createElement('canvas')
  let mood = first
  let front = 1 // the floor unit that fades in
  let fadeFrom = -Infinity
  const floor = (unit: number) => {
    paintFloor(paper, canvas.width, canvas.height, mood, dpr)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper)
  }

  let s: Surface = surface(2, 2)
  let bytes = new Uint8Array(16)
  let cell = 4
  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    gl.viewport(0, 0, canvas.width, canvas.height)
    // 4 px cells (5 on a phone), coarser on big screens: at most about 85,000 cells, about 3 ms a frame on a laptop.
    cell = Math.max(w < 700 ? 5 : 4, Math.ceil(Math.sqrt((w * h) / 85_000)))
    s = surface(Math.ceil(w / cell), Math.ceil(h / cell))
    bytes = new Uint8Array(s.w * s.h * 4)
    floor(1)
    floor(2)
    fadeFrom = -Infinity
  }
  resize()

  // Screen px to cells.
  const at = (x: number, y: number) => {
    const b = canvas.getBoundingClientRect()
    return [(x - b.left) / cell, (y - b.top) / cell]
  }
  let lastTouch = performance.now()
  const touch = (x: number, y: number, radius: number, strength: number) => {
    const [cx, cy] = at(x, y)
    drop(s, cx, cy, radius, strength)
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
    if (!reduce) {
      rainDebt += drops * dt
      for (; rainDebt >= 1; rainDebt--) drop(s, Math.random() * s.w, Math.random() * s.h, 1.5 + Math.random() * 1.8, 2.4 + Math.random() * 1.6)
      chopDebt += c.perFrame * dt * 60
      for (; chopDebt >= 1; chopDebt--) drop(s, Math.random() * s.w, Math.random() * s.h, 1.2, c.strength)
    }
    const fading = t - fadeFrom < 900
    // Still water with nothing falling on it: keep the last picture and save the work.
    const busy = (!reduce && (drops > 0 || c.perFrame > 0)) || t - lastTouch < 12000
    if (busy) {
      step(s)
      slopes(s, bytes)
      gl.activeTexture(gl.TEXTURE0)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, s.w, s.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    }
    if (busy || fading) {
      const m = Math.min(1, (t - fadeFrom) / 900)
      gl.uniform1i(uA, front === 1 ? 2 : 1)
      gl.uniform1i(uB, front)
      gl.uniform1f(uMix, m * m * (3 - 2 * m))
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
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
    resizeTimer = window.setTimeout(resize, 150)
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
  else touch(0, 0, 0, 0) // draw the first frame
  frameId = requestAnimationFrame(frame)

  return {
    setMood(next: Mood) {
      if (next === mood) return
      mood = next
      front = front === 1 ? 2 : 1
      floor(front)
      fadeFrom = performance.now()
    },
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
