/**
 * The flood the closing cue plays over the last slide: the slide melting
 * under the water and the water drawn on the glass, every frame moving what
 * each draws in place, so a frame writes no new string.
 */
import { clamp, lerp } from '../../../../.vitepress/lib/shared/svg.ts'
import { smoothstep }  from '../../../../.vitepress/lib/shared/timing.ts'
import * as loop       from '../../beats/loop.ts'
import type { Corner } from '../../corner/corner.ts'
import { seeded }      from '../../stage/random.ts'
import { H, W }        from '../../stage/schemas.ts'
import { opacityOf }   from '../../stage/svg.ts'
import { Melting }     from './melting.ts'
import * as tide       from './tide.ts'
import { Water }       from './water.ts'

/**
 * The flood the cue plays over the slide: the slide melting under the water
 * and the water drawn on the glass, every frame moving what each draws in
 * place.
 */
export class Flood implements loop.Framed {
  readonly #beads    : tide.Drop[]
  readonly #bubbles  : tide.Bubble[]
  readonly #fades    : { from: number, part: SVGGElement, seen: number, span: number }[]
  readonly #lip      : readonly number[]
  readonly #melting  : Melting
  readonly #outline  : DOMPoint[]
  #rested            = 0
  readonly #rim      : DOMPoint[]
  #start             = 0
  readonly #streaks  : tide.Streak[]
  readonly #water    : Water
  readonly #xs       : readonly number[]

  constructor(svg: SVGSVGElement, corner: Corner) {
    const random  = seeded(tide.CUE.seed)
    this.#melting = new Melting(svg, corner, tide.CUE.seed, random)
    this.#water   = new Water(svg.closest('.tk-frame')!, tide.CUE.seed)
    const edge    = tide.sheetEdge(random)
    this.#xs      = Array.from({ length: W / 16 + 1 }, (_, index) => index * 16)
    this.#lip     = this.#xs.map(x => edge(x) * 0.35)
    this.#melting.wetUnder(this.#xs.map((x, index) => [x, tide.WET.lift + this.#lip[index]!]), tide.WET.tall)
    this.#bubbles = tide.bubblesOf(this.#water, random)
    this.#beads   = tide.beadsOf(this.#water, random, edge)
    this.#streaks = tide.streaksOf(this.#water, random, edge)
    this.#melting.melting((x, y) => this.#passes(x, y))
    // The slide's ground goes too: the blue of its lines under the horizon, then the rest of its terrain and
    // the shade behind its words, each fading at a pace of its own once the water is over it, its draws from
    // a seed apart so the cue's own stay as they were.
    const own    = seeded(tide.CUE.seed + 11)
    const ground = [
      [svg.querySelector<SVGGElement>('.tk-underwater'), 600],
      [this.#melting.rest, 450]
    ] as const
    this.#fades = ground.flatMap(([part, y]) =>
      part ? [{
        from : this.#passes(W / 2, y) + 0.1 + own() * 0.3,
        part : part,
        seen : 1000,
        span : 1 + own() * 0.4
      }] : [])
    this.#rim     = this.#xs.map(() => this.#water.rim.points.appendItem(svg.createSVGPoint()))
    this.#outline = [...this.#xs, W, 0].map(() => this.#water.outline.points.appendItem(svg.createSVGPoint()))
    this.#outline.at(-2)!.x = W
    this.#outline.at(-2)!.y = this.#outline.at(-1)!.y = H + 60
  }

  /**
   * Stops the flood where it stands, the veil taken down and the corner put
   * back in its place.
   */
  dispose(): void {
    loop.drop(this)
    this.#water.dispose()
    this.#melting.dispose()
  }

  frame(now: number): void {
    const t = loop.paused() ? tide.CUE.length : (now - this.#start) / 1000
    this.#draw(Math.min(t, tide.CUE.length))
    if (t >= tide.CUE.length) loop.drop(this)
  }

  /**
   * Plays the flood from now.
   */
  play(): void {
    this.#start = performance.now()
    loop.add(this)
  }

  /**
   * Draws the beads, each showing as the falling surface at `level` leaves
   * it, fading in over a few frames, and the larger sliding on, `dt` seconds
   * on at `now` on the clock the beads keep.
   */
  #beading(t: number, now: number, dt: number, level: number): void {
    for (const bead of this.#beads) {
      if (!bead.shown && t > tide.TIDE.drain && bead.y + bead.r < level + bead.edge) {
        bead.shown = true
        bead.from  = t
      }
      if (!bead.shown) continue
      if (bead.from >= 0) {
        const o                = clamp((t - bead.from) / 0.15)
        bead.use.style.opacity = opacityOf(o)
        if (o === 1) bead.from = -1
      }
      if (bead.sliding) this.#water.slip(bead, now, dt, bead.phase)
    }
  }

  /**
   * Draws the bubbles rising through the water under the surface at `level`,
   * each fading in over a fifth of a second once the surface has passed it,
   * fading out as it nears it, and gone soon after the drain begins.
   */
  #bubbling(t: number, level: number): void {
    for (const bubble of this.#bubbles) {
      const y    = H + 30 - bubble.pace * (t - bubble.at)
      const x    = bubble.x + 8 * Math.sin(bubble.sway + t * 3)
      const deep = t > bubble.at ? clamp((y - level - this.#lipAt(x) - bubble.r - 6) / 30) : 0
      if (deep > 0 && bubble.wet < 0) bubble.wet = t
      const gone = clamp((t - tide.TIDE.drain) / 0.4)
      const seen = Math.round(100 * deep * clamp((t - bubble.wet) / 0.2) * (1 - gone))
      if (seen !== bubble.seen) {
        bubble.seen              = seen
        bubble.dot.style.opacity = opacityOf(seen / 100)
      }
      if (seen) {
        bubble.dot.cx.baseVal.value = x
        bubble.dot.cy.baseVal.value = y
      }
    }
  }

  /**
   * Draws the flood at `t` seconds into the cue.
   */
  #draw(t: number): void {
    const now    = tide.restAt(t)
    const dt     = now - this.#rested
    this.#rested = now
    const level  = tide.levelAt(t)
    this.#surface(t, level)
    this.#bubbling(t, level)
    this.#beading(t, now, dt, level)
    this.#fading(t)
    this.#draining(now, level)
    this.#melting.meltAt(t, 1.2, 240)
  }

  /**
   * Draws the rivulets left as the sheet drains, each from where its top has
   * drained to by `now` down to the sheet's edge below it at `level`.
   */
  #draining(now: number, level: number): void {
    for (const streak of this.#streaks) {
      const top                    = streak.from + Math.max(0, now - streak.at) ** 1.3 * streak.pace
      const foot                   = level + streak.lip
      const runs                   = now > streak.at && foot - top > 6
      streak.line.style.visibility = runs ? '' : 'hidden'
      if (!runs) continue
      for (let k = 0; k < tide.RUN; k++) {
        const u             = k / (tide.RUN - 1)
        streak.points[k]!.x = streak.x + 2 * (1 - u) * u * streak.lean
        streak.points[k]!.y = lerp(top, foot, u)
      }
    }
  }

  /**
   * Fades the slide's ground out once the water is over each part of it,
   * hiding a part once gone and dropping its filter, so its sway draws
   * nothing more.
   */
  #fading(t: number): void {
    for (const fade of this.#fades) {
      const seen = Math.round(1000 * (1 - smoothstep((t - fade.from) / fade.span)))
      if (seen === fade.seen) continue
      fade.seen               = seen
      fade.part.style.opacity = opacityOf(seen / 1000)
      if (seen === 0) {
        fade.part.style.visibility = 'hidden'
        fade.part.removeAttribute('filter')
      }
    }
  }

  /**
   * The lip of the sheet's edge nearest `x`.
   */
  #lipAt(x: number): number {
    return this.#lip[Math.round(clamp(x / 16, 0, this.#xs.length - 1))]!
  }

  /**
   * When the swelling surface first passes (`x`, `y`), so a line goes under
   * along its waves.
   */
  #passes(x: number, y: number): number {
    for (let t = tide.TIDE.rise; t < tide.TIDE.full; t += 0.01) {
      if (tide.levelAt(t) + this.#lipAt(x) + tide.swellAt(x, t) < y) return t
    }
    return tide.TIDE.full
  }

  /**
   * Draws the surface at `level` and everything drawn on it: the water's
   * outline and rim, its tint and the wet image under it, the drift, the
   * warp, and the drip, and the break's foam, flash, and heave.
   */
  #surface(t: number, level: number): void {
    for (let index = 0; index < this.#xs.length; index++) {
      const x             = this.#xs[index]!
      this.#rim[index]!.x = this.#outline[index]!.x = x
      this.#rim[index]!.y = this.#outline[index]!.y = level + this.#lip[index]! + tide.swellAt(x, t)
    }
    this.#water.body.style.opacity    = t > tide.TIDE.rise ? '1' : '0'
    this.#water.tint.y1.baseVal.value = level - 10
    this.#water.tint.y2.baseVal.value = level + 700
    this.#melting.wetAt(level - tide.WET.lift, tide.WET.tall)
    // The water's drift slows smoothly to a stop as the cue ends, never past the 300 its noise has room for.
    const flow = 300 * (1 - (1 - t / tide.CUE.length) ** 2)
    const warp = 22 * smoothstep((t - tide.TIDE.rise) / 0.4) + 8 * Math.exp(-(((t - 1.5) / 0.25) ** 2))
    this.#melting.flowAt(flow)
    this.#water.sheenAt(flow)
    this.#melting.warpAt(warp, 110 * clamp((t - 0.3) / 2.6))
    // The break: foam swells white over a fifth of a second as the water tops the frame, then drains away.
    const since = t - tide.TIDE.crest
    const foam  = 0.85 * smoothstep((since + 0.12) / 0.2) * (1 - smoothstep((since - 0.08) / 0.6))
    this.#water.foamAt(foam, level)
    const flash                     = 0.05 * smoothstep(since / 0.08) * (1 - clamp((since - 0.08) / 0.3))
    this.#water.flash.style.opacity = opacityOf(flash)
    // The break heaves the slide, swelling and dying away slowly enough to stay smooth at any frame rate.
    this.#melting.jolt(since > 0 ? 1.6 * (1 - Math.exp(-since * 25)) * Math.exp(-since * 5) : 0, since, 0.3)
  }
}
