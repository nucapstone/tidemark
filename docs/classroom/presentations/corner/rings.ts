/**
 * The speaker's voice prints a train of waves from the portrait's rim.
 * Each wave owns its samples for the life of the page, so a frame allocates
 * nothing.
 */
import { clamp, cubicOut, lerp } from '@tidemark/kit/drawing'
import { converter, formatCss, parse } from 'culori'

import * as loop from '../beats/loop.ts'
import { H, SPOT, W } from '../stage/schemas.ts'

/**
 * Where a speaker's voice is read from: how loud it is, how high it sits, and
 * how bright it sounds, each from zero to one, read once a frame.
 */
export interface Voice {
  bright: number
  level: number
  pitch: number
  read(): void
}

/**
 * The box the waves travel in and the scale of the entrance rings inside it.
 */
export const CANVAS = { height: 330, left: 1248, top: 570, width: 352 } as const
export const UNITS = SPOT.r / 54.3

/**
 * The canvas the rings are drawn on inside `frame`, set over the box they are
 * drawn in on the stage.
 */
export function canvasIn(frame: HTMLElement): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { className: 'tk-rings' })
  const { height, left, top, width } = CANVAS
  Object.assign(canvas.style, {
    height: `${(height / H) * 100}%`,
    left: `${(left / W) * 100}%`,
    top: `${(top / H) * 100}%`,
    width: `${(width / W) * 100}%`
  })
  frame.append(canvas)
  return canvas
}

/**
 * Waves open between 198 and 372 degrees, clear of the stamp and stage foot.
 * The rim's stroke extends 1.5 units past its center line. A wave travels
 * at about 70 units a second, keeping four units clear of the stage edges.
 */
const RAD = Math.PI / 180
const REACH = (58 + 3.35 / 2) * UNITS * 2.25
const WAVE = { fan: 26, pool: 24, print: 0.3, rim: SPOT.r + 2.5, speed: 70, steps: 28 } as const

/**
 * The angle on the rim where the wave starts. Similar tones fan out instead
 * of piling up at one point. Each tip has at least 34 degrees to open into.
 */
function angleOf(tone: number, last: number): number {
  const angle = lerp(232, 338, tone)
  if (Math.abs(angle - last) >= WAVE.fan) return angle
  const step = angle >= last ? WAVE.fan : -WAVE.fan
  const next = last + step
  return next < 232 || next > 338 ? last - step : next
}

/**
 * One wave. A low tone gives it a long, flat front over the upper left of
 * the portrait. A bright tone gives it a tighter curve toward the right.
 */
function emptyWave() {
  return {
    alpha: 0,
    born: -10,
    dx: 0,
    dy: 0,
    end: 0,
    inner: new Float64Array((WAVE.steps + 1) * 2),
    level: new Float32Array(WAVE.steps / 2 + 1),
    life: 0,
    printed: 0,
    span: 0,
    start: 0,
    stretch: 0,
    thick: 0,
    tone: 0
  }
}

type Wave = ReturnType<typeof emptyWave>

/**
 * At its onset a wave hugs the rim, its loudness setting its thickness
 * and reach. Shorten the arc where a stretched tip would pass the stamp.
 */
function begin(w: Wave, t: number, angle: number, tone: number, level: number): void {
  w.born = t
  w.alpha = 0.3 + 0.5 * level
  w.tone = Math.round(10 * tone)
  w.dx = Math.cos(angle * RAD)
  w.dy = Math.sin(angle * RAD)
  w.stretch = lerp(1.3, 0.85, tone)
  w.printed = 0
  w.level.fill(0)
  const loud = clamp((level - 0.14) / 0.76)
  w.thick = lerp(1.2, 11, loud ** 1.2)
  w.start = WAVE.rim + w.thick / 2
  const room = Math.min(angle - 198, 372 - angle) * RAD
  const span = ((lerp(130, 84, tone) + 24 * loud) * RAD) / 2
  w.span = Math.min(span, Math.atan2(Math.sin(room), Math.max(1, w.stretch) * Math.cos(room)))
  w.end = limit(w, w.start + lerp(28, 115, loud))
  w.life = Math.max(0.3, (w.end - w.start) / WAVE.speed)
}

/**
 * Traces the outer edge from tip to tip and the inner edge back. The
 * band opens over 180 ms, slowing a little as it travels out and fades.
 */
function draw(w: Wave, ctx: CanvasRenderingContext2D, age: number, share: number): void {
  const radius = lerp(w.start, w.end, share * (1.15 - 0.15 * share))
  const stretch = lerp(1, w.stretch, share)
  const span = w.span * (0.3 + 0.7 * cubicOut(age / 0.18))
  ctx.beginPath()
  for (let j = 0; j <= WAVE.steps; j++) {
    const u = (2 * j) / WAVE.steps - 1
    const f = u * span
    const level = w.level[Math.abs(j - WAVE.steps / 2)]!
    const thick = w.thick * Math.cos((u * Math.PI) / 2) ** 0.7 * (0.5 + 0.5 * level)
    const c = Math.cos(f)
    const s = Math.sin(f) * stretch
    const x = c * w.dx - s * w.dy
    const y = c * w.dy + s * w.dx
    const out = radius + thick / 2
    const into = radius - thick / 2
    if (j === 0) ctx.moveTo(out * x, out * y)
    else ctx.lineTo(out * x, out * y)
    w.inner[j * 2] = into * x
    w.inner[j * 2 + 1] = into * y
  }
  for (let j = WAVE.steps; j >= 0; j--) ctx.lineTo(w.inner[j * 2]!, w.inner[j * 2 + 1]!)
  ctx.fill('evenodd')
}

/**
 * Prints the syllable from the center out to either tip over 300 ms.
 */
function imprint(w: Wave, age: number, level: number): void {
  const end = Math.floor((clamp(age / WAVE.print) * WAVE.steps) / 2)
  while (w.printed <= end) w.level[w.printed++] = clamp(level / 0.9)
}

/**
 * Limits travel so the stretched front stays clear of both stage edges.
 */
function limit(w: Wave, end: number): number {
  for (let j = 0; j <= WAVE.steps; j++) {
    const f = ((2 * j) / WAVE.steps - 1) * w.span
    const c = Math.cos(f)
    const s = Math.sin(f) * w.stretch
    const x = c * w.dx - s * w.dy
    const y = c * w.dy + s * w.dx
    end = Math.min(end, (REACH - w.thick / 2) / Math.hypot(x, y))
    if (x > 0) end = Math.min(end, (W - 4 - SPOT.cx - w.thick / 2) / x)
    if (y > 0) end = Math.min(end, (H - 4 - SPOT.cy - w.thick / 2) / y)
  }
  return Math.max(w.start, end)
}

/**
 * The live and recorded voices both report normalized brightness and level.
 * Set the shape from those readings at onset and keep drawing older waves
 * on the same clock through silence and slide changes.
 */
export class Printing {
  #angle = -360
  readonly #bright = new Float32Array(32)
  readonly #heard = new Float64Array(32).fill(-10)
  readonly #heardAt = new Float32Array(32)
  #inks: string[] = []
  #lastOnset = -10
  #lift = 1
  #next = 0
  #scale = 1
  #slot = 0
  readonly #waves = Array.from({ length: WAVE.pool }, emptyWave)

  /**
   * Draws every wave still traveling at the frame's time in milliseconds.
   */
  draw(canvas: HTMLCanvasElement, now: number, voice: Voice | null, shown: { alpha: number; size: number }): void {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (loop.paused()) return
    const t = now / 1000
    if (voice) this.#listen(t, voice)
    const left = (SPOT.cx - CANVAS.left) * this.#scale
    const top = (SPOT.cy - CANVAS.top) * this.#scale
    const size = this.#scale * shown.size
    ctx.setTransform(size, 0, 0, size, left, top)
    for (let i = 0; i < this.#waves.length; i++) {
      const wave = this.#waves[i]!
      const age = t - wave.born
      if (age < 0 || age >= wave.life) continue
      imprint(wave, age, voice?.level ?? 0)
      const share = age / wave.life
      const alpha = Math.min(1, wave.alpha * this.#lift) * clamp(age / 0.1) * (1 - share) ** 1.3 * shown.alpha
      if (alpha <= 0.002) continue
      ctx.globalAlpha = alpha
      ctx.fillStyle = this.#inks[wave.tone]!
      draw(wave, ctx, age, share)
    }
  }

  /**
   * Sizes the canvas's pixels to the box it stands in on the page.
   */
  fit(canvas: HTMLCanvasElement): void {
    const ratio = window.devicePixelRatio || 1
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio))
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio))
    this.#scale = canvas.width / CANVAS.width
  }

  /**
   * Forgets the old voice and its waves after a seek.
   */
  reset(): void {
    this.#angle = -360
    this.#lastOnset = -10
    this.#next = 0
    this.#slot = 0
    this.#heard.fill(-10)
    for (const wave of this.#waves) wave.life = 0
  }

  /**
   * Makes eleven shades of the rim's blue, lifting the waves in the dark.
   */
  tint(ink: string): void {
    const base = converter('oklch')(parse(ink.trim()))
    if (!base) return
    const dark = document.documentElement.classList.contains('dark')
    this.#lift = dark ? 1.4 : 1
    this.#inks = Array.from({ length: 11 }, (_, index) =>
      formatCss({
        ...base,
        c: base.c * ((dark ? 0.6 : 0.3) + (1.2 * index) / 10),
        l: base.l + (dark ? 0.02 : 0.075)
      })
    )
  }

  /**
   * A rise in level or change in tone over the past 120 ms starts a wave,
   * at least 70 ms after the last one.
   */
  #listen(t: number, voice: Voice): void {
    const { bright, level } = voice
    let low = level
    let earliest = t
    let then = bright
    for (let i = 0; i < this.#heard.length; i++) {
      const time = this.#heard[i]!
      if (time > t || t - time > 0.12) continue
      low = Math.min(low, this.#heardAt[i]!)
      if (time < earliest) {
        earliest = time
        then = this.#bright[i]!
      }
    }
    this.#heard[this.#slot] = t
    this.#heardAt[this.#slot] = level
    this.#bright[this.#slot] = bright
    this.#slot = (this.#slot + 1) % this.#heard.length
    const rising = level - low >= 0.06 || Math.abs(bright - then) >= 0.12
    if (level < 0.14 || !rising || t - this.#lastOnset < 0.07) return
    this.#lastOnset = t
    this.#angle = angleOf(bright, this.#angle)
    begin(this.#waves[this.#next]!, t, this.#angle, bright, level)
    this.#next = (this.#next + 1) % WAVE.pool
  }
}
