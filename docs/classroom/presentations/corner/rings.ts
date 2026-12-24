/**
 * The speaker's voice prints a train of waves from the portrait's rim.
 * Each wave owns its samples for the life of the page, so a frame of a live
 * voice allocates nothing. A recording's waves arrive already made.
 */
import { clamp } from '@tidemark/kit/drawing'
import { formatCss, modeOklch, modeRgb, parse, useMode } from 'culori/fn'

import * as loop from '../beats/loop.ts'
import { H, SPOT, W } from '../stage/schemas.ts'
import { Onsets } from './onsets.ts'
import * as waves from './waves.ts'

// `culori/fn` reads only the registered color spaces, and the rim's computed stroke is an rgb() color.
useMode(modeRgb)
const toOklch = useMode(modeOklch)

/**
 * A recording's waves, a take for each speaker's stretch, each take showing from
 * its second `shown` until the next one does.
 */
export interface Recorded {
  takes: readonly { shown: number; waves: readonly waves.Wave[] }[]
}

/**
 * Where a live voice is read from: how loud it is, how high it sits, and how
 * bright it sounds, each from zero to one, read once a frame.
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
 * Prints a live voice's waves or a recording's. A live voice sets each wave's
 * shape at its onset. A recording's waves are a function of the moment, so it
 * draws the same however the moment is reached.
 */
export class Printing {
  #angle = -360
  #inks: string[] = []
  #lift = 1
  #next = 0
  readonly #onsets = new Onsets()
  #scale = 1
  readonly #waves = Array.from({ length: waves.WAVE.pool }, waves.emptyWave)

  /**
   * Draws every wave still traveling at the frame's time in milliseconds.
   */
  draw(
    canvas: HTMLCanvasElement,
    now: number,
    voice: Recorded | Voice | null,
    shown: { alpha: number; size: number }
  ): void {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (loop.paused()) return
    const t = now / 1000
    const recorded = voice && 'takes' in voice ? voice : null
    const live = voice && 'read' in voice ? voice : null
    if (live) this.#listen(t, live)
    const drawn = recorded ? (recorded.takes.findLast(take => t >= take.shown)?.waves ?? []) : this.#waves
    const left = (SPOT.cx - CANVAS.left) * this.#scale
    const top = (SPOT.cy - CANVAS.top) * this.#scale
    const size = this.#scale * shown.size
    ctx.setTransform(size, 0, 0, size, left, top)
    for (let i = 0; i < drawn.length; i++) {
      const wave = drawn[i]!
      const age = t - wave.born
      if (age < 0 || age >= Math.min(wave.life, waves.WAVE.oldest)) continue
      if (!recorded) waves.imprint(wave, age, live?.level ?? 0)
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
   * Forgets the live voice and its waves after a seek.
   */
  reset(): void {
    this.#angle = -360
    this.#next = 0
    this.#onsets.clear()
    for (const wave of this.#waves) wave.life = 0
  }

  /**
   * Makes eleven shades of the rim's blue, lifting the waves in the dark.
   */
  tint(ink: string): void {
    const base = toOklch(parse(ink.trim()))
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

  /** Starts a wave of the live voice where a syllable opens. */
  #listen(t: number, voice: Voice): void {
    if (!this.#onsets.hear(t, voice)) return
    const { bright, level } = voice
    this.#angle = waves.angleOf(bright, this.#angle)
    const loud = clamp((level - 0.14) / 0.76)
    waves.begin(this.#waves[this.#next]!, t, this.#angle, bright, level, loud)
    this.#next = (this.#next + 1) % waves.WAVE.pool
  }
}
