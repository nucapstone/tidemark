/**
 * The rings the speaker's voice prints around the portrait, drawn on a canvas
 * of their own, every ring a slot of arrays made once, so a frame allocates
 * nothing.
 */
import { converter, formatCss, parse } from 'culori'

import { TAU, clamp } from '../../../.vitepress/lib/shared/drawing/svg.ts'
import * as loop      from '../beats/loop.ts'
import { SPOT }       from '../stage/schemas.ts'

/**
 * Where a speaker's voice is read from: how loud it is, how high it sits, and
 * how bright it sounds, each from zero to one, read once a frame.
 */
export interface Voice {
  bright : number
  level  : number
  pitch  : number
  read() : void
}

/**
 * The box the rings are drawn in, in the stage's units, wide enough for the
 * widest a ring travels out.
 */
export const CANVAS = { height: 300, left: 1280, top: 600, width: 320 } as const
/**
 * How the rings print the voice: the slots a ring takes in turn, the steps
 * clockwise from the top its band is printed in, the radius it is printed
 * round in its own units, how long it travels out and how far, and how long a
 * syllable's loudness takes to print round it.
 */
const RINGS = { grow: 0.85, life: 1.5, pool: 16, print: 0.3, radius: 58, steps: 48 } as const
/**
 * The scale the rings' own units take on the stage, where a ring printed round
 * `RINGS.radius` stands just outside the rim.
 */
export const UNITS = SPOT.r / 54.3

/**
 * The loudness a ring's band is printed with: a voice's onsets nearly all fall
 * between 0.4 and 1 on its scale, so that span opens out to the whole range,
 * and a small change in level is a visible change in the ring.
 */
const voiced = (loud: number): number => clamp((loud - 0.4) / 0.6)

/**
 * The rings, each born on a syllable's onset in the voice and printed with it
 * as it is spoken: its band's thickness runs round it clockwise from the top
 * with the loudness through the syllable, so a word that swells and fades
 * leaves a ring that swells and thins round its circle, and every ring travels
 * out at one speed, as a print runs off a press, so the gaps between them are
 * the speech's own rhythm. Pitch sets a ring's lightness and brightness its
 * chroma.
 */
export class Printing {
  readonly #alpha    = new Float32Array(RINGS.pool)
  readonly #born     = new Float64Array(RINGS.pool).fill(-10)
  readonly #heard    = new Float64Array(16).fill(-10)
  readonly #heardAt  = new Float32Array(16)
  #inks: string[]    = []
  #lastOnset         = -10
  #next              = 0
  #scale             = 1
  #slot              = 0
  readonly #thick    = new Float32Array(RINGS.pool * RINGS.steps)
  readonly #tone     = new Uint8Array(RINGS.pool)

  /**
   * Draws every ring still traveling out at the frame's time `now`, in
   * milliseconds, printing the rings the voice is still speaking, sized
   * `shown.size` and at `shown.alpha` with the body.
   */
  draw(
    canvas : HTMLCanvasElement,
    now    : number,
    voice  : Voice | null,
    shown  : { alpha: number, size: number }
  ): void {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const t = now / 1000
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (voice && !loop.paused()) this.#listen(t, voice)
    const left = (SPOT.cx - CANVAS.left) * this.#scale
    const top  = (SPOT.cy - CANVAS.top) * this.#scale
    for (let ring = 0; ring < RINGS.pool; ring++) {
      const age   = t - this.#born[ring]!
      const share = age / RINGS.life
      if (age < 0 || share >= 1) continue
      const alpha = this.#alpha[ring]! * clamp(age / 0.1) * (1 - share) ** 1.3 * shown.alpha
      if (alpha <= 0.002) continue
      const size = this.#scale * UNITS * shown.size * (1 + share * RINGS.grow)
      ctx.setTransform(size, 0, 0, size, left, top)
      ctx.globalAlpha = alpha
      ctx.fillStyle   = this.#inks[this.#tone[ring]!]!
      this.#band(ctx, ring)
      ctx.fill('evenodd')
    }
  }

  /**
   * Sizes the canvas's pixels to the box it stands in on the page.
   */
  fit(canvas: HTMLCanvasElement): void {
    const ratio   = window.devicePixelRatio || 1
    canvas.width  = Math.max(1, Math.round(canvas.clientWidth * ratio))
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio))
    this.#scale   = canvas.width / CANVAS.width
  }

  /**
   * Makes the eleven lightnesses by eleven chromas of the ring's color, from
   * `ink`, the scheme's water blue, as strings made once for each scheme.
   */
  tint(ink: string): void {
    const base = converter('oklch')(parse(ink.trim()))
    if (!base) return
    this.#inks = Array.from({ length: 121 }, (_, index) => {
      const [light, sat] = [Math.floor(index / 11) / 10, (index % 11) / 10]
      return formatCss({ ...base, c: base.c * (0.3 + sat), l: base.l + (light - 0.35) * 0.3 })
    })
  }

  /**
   * Traces ring `ring`'s band: its outer edge clockwise from the top and its
   * inner edge back, so the band is a ring with its hole.
   */
  #band(ctx: CanvasRenderingContext2D, ring: number): void {
    ctx.beginPath()
    this.#edge(ctx, ring, 1)
    this.#edge(ctx, ring, -1)
  }

  /**
   * Traces one edge of ring `ring`'s band, half its thickness out from the
   * radius it is printed round, clockwise from the top for the outer edge,
   * `side` 1, and back for the inner, `side` -1.
   */
  #edge(ctx: CanvasRenderingContext2D, ring: number, side: -1 | 1): void {
    for (let j = 0; j <= RINGS.steps; j++) {
      const k     = (side > 0 ? j : RINGS.steps - j) % RINGS.steps
      const angle = k / RINGS.steps * TAU - Math.PI / 2
      const r     = RINGS.radius + side * this.#thick[ring * RINGS.steps + k]! / 2
      if (j === 0) ctx.moveTo(r * Math.cos(angle), r * Math.sin(angle))
      else ctx.lineTo(r * Math.cos(angle), r * Math.sin(angle))
    }
  }

  /**
   * Reads the voice once a frame: births a ring on each syllable's onset, a
   * rise of 0.15 within 120 ms to over 0.3 at least 0.14 seconds after the
   * last, and prints the rings still being spoken with the loudness now.
   */
  #listen(t: number, voice: Voice): void {
    const level               = voice.level
    this.#heard[this.#slot]   = t
    this.#heardAt[this.#slot] = level
    this.#slot                = (this.#slot + 1) % this.#heard.length
    let low                   = level
    for (let index = 0; index < this.#heard.length; index++) {
      if (t - this.#heard[index]! <= 0.12 && this.#heardAt[index]! < low) low = this.#heardAt[index]!
    }
    if (level >= 0.3 && level - low >= 0.15 && t - this.#lastOnset >= 0.14) {
      this.#lastOnset   = t
      const ring        = this.#next
      this.#next        = (this.#next + 1) % RINGS.pool
      this.#born[ring]  = t
      this.#alpha[ring] = 0.3 + 0.5 * voiced(0.4 + 0.6 * level)
      this.#tone[ring]  = Math.round(10 * (0.1 + 0.9 * voice.pitch)) * 11 + Math.round(10 * voice.bright)
      this.#thick.fill(0.15, ring * RINGS.steps, (ring + 1) * RINGS.steps)
    }
    const thick = 0.15 + 3.2 * level ** 2
    for (let ring = 0; ring < RINGS.pool; ring++) {
      const printed = (t - this.#born[ring]!) / RINGS.print
      if (printed < 0 || printed > 1) continue
      this.#thick[ring * RINGS.steps + Math.min(RINGS.steps - 1, Math.floor(printed * RINGS.steps))] = thick
    }
  }
}
