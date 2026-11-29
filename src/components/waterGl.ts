import { drop, slopes, step, surface, type Mood, type Surface } from '../lib/water'

/**
 * The water's drawing, shared by the page's background and the live scene: WebGL bends a painted sea floor under the
 * slopes of a wave surface (src/lib/water.ts) and lights it. The caller paints the floor and runs the frames.
 */

/** Deep, mid and light water for each mood (docs/design/water-ripples.html). */
export const PALETTE: Record<Mood, [string, string, string]> = {
  clear: ['#021a2c', '#075476', '#33b3c4'],
  cloud: ['#06131d', '#1c3b50', '#5d8799'],
  rain: ['#02070c', '#0f2533', '#3a6274'],
  night: ['#010811', '#0a2238', '#4b84b0'],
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

export interface WaterOptions {
  /** Paints the sea floor for a mood onto a canvas of w x h device px. */
  paint: (c: CanvasRenderingContext2D, w: number, h: number, mood: Mood, dpr: number) => void
  /** Px per cell of the wave grid, for a canvas of w x h css px. */
  cell: (w: number, h: number) => number
  /** Land cells for a grid of gw x gh, `cell` px each: the ripples stop and reflect there. */
  wall?: (gw: number, gh: number, cell: number) => Uint8Array
  /** Canvas px per css px. Default: the screen's, at most 2. Fewer px is less work in every frame. */
  dpr?: number
}

export interface WaterGl {
  /** Size of the canvas in css px. */
  readonly width: number
  readonly height: number
  /** Reads the canvas's size again and repaints the floor. */
  resize(): void
  setMood(mood: Mood): void
  /** A drop at (x, y) css px from the canvas's top-left corner. */
  drop(x: number, y: number, radius: number, strength: number): void
  /** One frame at time `t`: a step of the waves when `moving`, a picture whenever something changed. */
  frame(t: number, moving: boolean): void
}

let grainTile: HTMLCanvasElement | null = null

/**
 * Fine grain on a painted floor, so its gradients do not band: a 64 px tile of faint white noise (0 to 6 levels on
 * dark water), repeated. Reading back and rewriting every pixel of the floor took about 90 ms on a slow phone.
 */
export function grain(c: CanvasRenderingContext2D, w: number, h: number) {
  if (!grainTile) {
    grainTile = document.createElement('canvas')
    grainTile.width = grainTile.height = 64
    const t = grainTile.getContext('2d')
    if (!t) return
    const img = t.createImageData(64, 64)
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
      img.data[i + 3] = Math.round(Math.random() * 6)
    }
    t.putImageData(img, 0, 0)
  }
  const pattern = c.createPattern(grainTile, 'repeat')
  if (!pattern) return
  c.save()
  c.fillStyle = pattern
  c.fillRect(0, 0, w, h)
  c.restore()
}

/** WebGL on the canvas, or null without it. */
export function createWaterGl(canvas: HTMLCanvasElement, first: Mood, opts: WaterOptions): WaterGl | null {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false })
  if (!gl) return null
  const dpr = opts.dpr ?? Math.min(2, window.devicePixelRatio || 1)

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

  // Unit 0: the slopes. Units 1 and 2: two floors, so a change of mood fades from one to the other.
  for (const unit of [0, 1, 2]) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v)
  }
  gl.uniform1i(gl.getUniformLocation(prog, 'uN'), 0)
  const uA = gl.getUniformLocation(prog, 'uA')
  const uB = gl.getUniformLocation(prog, 'uB')
  const uMix = gl.getUniformLocation(prog, 'uMix')

  const paper = document.createElement('canvas')
  let mood = first
  let front = 1 // the floor unit that fades in
  let fadeFrom = -Infinity
  let dirty = true // the picture needs drawing even if nothing moves
  // Paints the floor once and loads it into each unit given.
  const floor = (...units: number[]) => {
    paper.width = canvas.width
    paper.height = canvas.height
    const c = paper.getContext('2d')
    if (!c) return
    opts.paint(c, canvas.width, canvas.height, mood, dpr)
    for (const unit of units) {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper)
    }
  }

  let s: Surface = surface(2, 2)
  let bytes = new Uint8Array(16)
  let cell = 4
  let width = 0
  let height = 0
  const resize = () => {
    width = canvas.clientWidth
    height = canvas.clientHeight
    canvas.width = Math.max(1, Math.round(width * dpr))
    canvas.height = Math.max(1, Math.round(height * dpr))
    gl.viewport(0, 0, canvas.width, canvas.height)
    cell = opts.cell(width, height)
    const gw = Math.max(3, Math.ceil(width / cell))
    const gh = Math.max(3, Math.ceil(height / cell))
    s = surface(gw, gh, opts.wall ? opts.wall(gw, gh, cell) : null)
    bytes = new Uint8Array(gw * gh * 4)
    slopes(s, bytes)
    gl.activeTexture(gl.TEXTURE0)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gw, gh, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    floor(1, 2)
    fadeFrom = -Infinity
    dirty = true
  }
  resize()

  return {
    get width() {
      return width
    },
    get height() {
      return height
    },
    resize,
    setMood(next) {
      if (next === mood) return
      mood = next
      front = front === 1 ? 2 : 1
      floor(front)
      fadeFrom = performance.now()
    },
    drop(x, y, radius, strength) {
      drop(s, x / cell, y / cell, radius, strength)
    },
    frame(t, moving) {
      if (moving) {
        step(s)
        slopes(s, bytes)
        gl.activeTexture(gl.TEXTURE0)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, s.w, s.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
      }
      const fading = t - fadeFrom < 900
      if (!moving && !fading && !dirty) return
      const m = Math.min(1, (t - fadeFrom) / 900)
      gl.uniform1i(uA, front === 1 ? 2 : 1)
      gl.uniform1i(uB, front)
      gl.uniform1f(uMix, m * m * (3 - 2 * m))
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      dirty = false
    },
  }
}
