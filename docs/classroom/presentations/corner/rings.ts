/**
 * The speaker's voice prints a train of waves from the portrait's rim.
 * Each wave owns its samples for the life of the page, so a frame of a live
 * voice allocates nothing. A recording's waves are made once, a take at a time.
 */
import { clamp } from '@tidemark/kit/drawing'
import { converter, formatCss, parse } from 'culori'
import { bisectLeft } from 'd3-array'

import * as loop from '../beats/loop.ts'
import { H, SPOT, W } from '../stage/schemas.ts'
import { Onsets } from './onsets.ts'
import * as waves from './waves.ts'

/**
 * A stretch of a recording one speaker holds, heard from `from` to `to` in
 * seconds, its rings showing from `shown`.
 */
export interface Span {
  from: number
  shown: number
  to: number
}

/**
 * Where a speaker's voice is read from: how loud it is, how high it sits, and
 * how bright it sounds, each from zero to one, read once a frame. A voice off a
 * recording names the seconds between its readings as `every` and its takes as
 * `spans`, and is read at any moment of the recording once `ready`.
 */
export interface Voice {
  bright: number
  every?: number
  level: number
  pitch: number
  read(at?: number): void
  ready?: boolean
  spans?: readonly Span[]
}

/**
 * The box the waves travel in and the scale of the entrance rings inside it.
 */
export const CANVAS = { height: 330, left: 1248, top: 570, width: 352 } as const

/** The seconds before a take it is read from, so its level starts at rest. */
const LEAD = 1

/** The seconds after an onset its loudness is the peak of. */
const PEAK = 0.15

/**
 * The share of the other `values` each one stands above, from zero for the
 * least to one for the greatest, and a half for a value alone.
 */
function ranked(values: readonly number[]): number[] {
  const sorted = values.toSorted((a, b) => a - b)
  return values.map(value => (sorted.length > 1 ? bisectLeft(sorted, value) / (sorted.length - 1) : 0.5))
}

/**
 * Prints every wave of one take of a recording, heard whole first, since a
 * syllable's loudness and tone are its ranks among the take's own. Its
 * loudness is half its peak level and half that peak's rank, as the talk's
 * video draws it, and its tone is the rank of its brightness.
 */
function printed(span: Span, voice: Voice): waves.Wave[] {
  const every = voice.every!
  const onsets = new Onsets()
  const levels: number[] = []
  const said: { bright: number; level: number; step: number }[] = []
  for (let step = Math.max(0, Math.ceil((span.from - LEAD) / every)); step * every < span.to + 0.3; step++) {
    const at = step * every
    voice.read(at)
    levels[step] = voice.level
    if (at < span.from || at >= span.to || !onsets.hear(at, voice)) continue
    said.push({ bright: voice.bright, level: voice.level, step: step })
  }
  const peaks = said.map(({ step }) => Math.max(...levels.slice(step, step + Math.round(PEAK / every))))
  const louder = ranked(peaks)
  const tones = ranked(said.map(({ bright }) => bright))
  let angle = -360
  return said.map(({ level, step }, index) => {
    const wave = waves.emptyWave()
    const loud = (clamp((peaks[index]! - 0.3) / 0.6) + louder[index]!) / 2
    angle = waves.angleOf(tones[index]!, angle)
    waves.begin(wave, step * every, angle, tones[index]!, level, loud)
    for (let k = 0; k <= Math.ceil(waves.WAVE.print / every); k++) {
      waves.imprint(wave, k * every, levels[step + k] ?? 0)
    }
    return wave
  })
}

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
 * A live voice sets each wave's shape at its onset. A recording's waves are a
 * function of the moment, so it draws the same however the moment is reached.
 */
export class Printing {
  #angle = -360
  #inks: string[] = []
  #lift = 1
  #next = 0
  readonly #onsets = new Onsets()
  #scale = 1
  readonly #takes = new WeakMap<Span, waves.Wave[]>()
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
    if (voice && !voice.every) this.#listen(t, voice)
    const drawn = voice?.every ? this.#recorded(t, voice) : this.#waves
    const left = (SPOT.cx - CANVAS.left) * this.#scale
    const top = (SPOT.cy - CANVAS.top) * this.#scale
    const size = this.#scale * shown.size
    ctx.setTransform(size, 0, 0, size, left, top)
    for (let i = 0; i < drawn.length; i++) {
      const wave = drawn[i]!
      const age = t - wave.born
      if (age < 0 || age >= Math.min(wave.life, waves.WAVE.oldest)) continue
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

  /** Starts a wave of the live voice where a syllable opens. */
  #listen(t: number, voice: Voice): void {
    if (!this.#onsets.hear(t, voice)) return
    const { bright, level } = voice
    this.#angle = waves.angleOf(bright, this.#angle)
    const loud = clamp((level - 0.14) / 0.76)
    waves.begin(this.#waves[this.#next]!, t, this.#angle, bright, level, loud)
    this.#next = (this.#next + 1) % waves.WAVE.pool
  }

  /**
   * The waves of the latest take showing at `t`, a take's waves made the first
   * time it is drawn.
   */
  #recorded(t: number, voice: Voice): readonly waves.Wave[] {
    const spans = voice.ready ? (voice.spans ?? []) : []
    for (let i = spans.length - 1; i >= 0; i--) {
      const span = spans[i]!
      if (t < span.shown) continue
      let take = this.#takes.get(span)
      if (!take) this.#takes.set(span, (take = printed(span, voice)))
      return take
    }
    return []
  }
}
