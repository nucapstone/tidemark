/**
 * The speaker's voice prints a train of waves from the portrait's rim.
 * Each wave owns its samples for the life of the page, so a frame allocates
 * nothing.
 */
import { clamp } from '@tidemark/kit/drawing'
import { converter, formatCss, parse } from 'culori'

import * as loop from '../beats/loop.ts'
import { H, SPOT, W } from '../stage/schemas.ts'
import * as waves from './waves.ts'

/**
 * Where a speaker's voice is read from: how loud it is, how high it sits, and
 * how bright it sounds, each from zero to one, read once a frame. A voice off a
 * recording names the seconds between its readings as `every`, and is read at
 * any moment of the recording once `ready`.
 */
export interface Voice {
  bright: number
  every?: number
  level: number
  pitch: number
  read(at?: number): void
  ready?: boolean
}

/**
 * The box the waves travel in and the scale of the entrance rings inside it.
 */
export const CANVAS = { height: 330, left: 1248, top: 570, width: 352 } as const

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
  /** The last reading of a recording heard, counted from its start. */
  #step: number | null = null
  readonly #waves = Array.from({ length: waves.WAVE.pool }, waves.emptyWave)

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
    if (voice?.every) this.#replay(t, voice.every, voice)
    else if (voice) this.#listen(t, voice)
    const left = (SPOT.cx - CANVAS.left) * this.#scale
    const top = (SPOT.cy - CANVAS.top) * this.#scale
    const size = this.#scale * shown.size
    ctx.setTransform(size, 0, 0, size, left, top)
    for (let i = 0; i < this.#waves.length; i++) {
      const wave = this.#waves[i]!
      const age = t - wave.born
      if (age < 0 || age >= wave.life) continue
      if (!voice?.every) waves.imprint(wave, age, voice?.level ?? 0)
      const share = age / wave.life
      const alpha = Math.min(1, wave.alpha * this.#lift) * clamp(age / 0.1) * (1 - share) ** 1.3 * shown.alpha
      if (alpha <= 0.002) continue
      ctx.globalAlpha = alpha
      ctx.fillStyle = this.#inks[wave.tone]!
      waves.draw(wave, ctx, age, share)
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
    this.#step = null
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
    this.#angle = waves.angleOf(bright, this.#angle)
    waves.begin(this.#waves[this.#next]!, t, this.#angle, bright, level)
    this.#next = (this.#next + 1) % waves.WAVE.pool
  }

  /**
   * Hears a recording up to `t`, a reading every `every` seconds from its
   * start, so a moment prints the same waves however it is reached and at any
   * frame rate. A first frame or a step back hears it again from the start.
   */
  #replay(t: number, every: number, voice: Voice): void {
    if (!voice.ready) return
    const last = Math.floor(t / every + 1e-6)
    let step = this.#step
    if (step === null || last < step) {
      this.reset()
      step = -1
    }
    while (step < last) {
      const at = ++step * every
      voice.read(at)
      this.#listen(at, voice)
      for (const wave of this.#waves) {
        const age = at - wave.born
        if (age >= 0 && age < wave.life) waves.imprint(wave, age, voice.level)
      }
    }
    this.#step = last
  }
}
