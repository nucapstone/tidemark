import * as svg      from '@tidemark/kit/drawing'
import { randomLcg } from 'd3-random'

import { of }                      from '../../drawing/paint.ts'
import { Ground }                  from '../aloft/ground.ts'
import type { Sighting }           from '../aloft/light.ts'
import type { Cycle }              from './cycle.ts'
import type { Flight }             from './flight.ts'
import { SETTLING, type Settling } from './schemas.ts'

/**
 * A stretch of the card a star keeps clear of, in pixels from the card's corner.
 */
export interface Clear {
  bottom : number
  left   : number
  right  : number
  top    : number
}

/**
 * One keyframe of a flare's part, as the browser's animations take it.
 */
type Framed = { offset: number, opacity?: number, transform?: string }

/**
 * The keyframes of each part of a flare over its crossing.
 */
export interface Flared {
  core   : Framed[]
  rig    : Framed[]
  spike  : Framed[]
  thread : Framed[]
}

/**
 * One pass's flare across the card's sky, measured on a card `size` in pixels.
 * It runs the days the map's front takes across the part of the plate the map
 * shows, along the heading the pass's track runs across the plate, in the order
 * the pass flies it. Its head enters on the card's edge as the front sets off
 * and flies as far as the front does on the screen, or the whole way across the
 * card where the map draws the front a shorter way, so it holds the front's speed
 * wherever the map stands taller than the card and only the front's days elsewhere.
 * Where the head leaves the card first, its thread runs on to the crossing's end.
 */
export class Crossing {
  readonly after  : number
  readonly closes : number
  readonly deg    : number
  readonly exit   : number
  readonly flight : Flight
  readonly from   : svg.Point
  readonly opens  : number
  readonly reach  : number
  readonly spare  : number
  readonly thread : number
  readonly to     : svg.Point

  readonly #spec: Settling

  constructor(flight: Flight, sighting: Sighting, [width, height]: svg.Point) {
    const { layout, network, spec }      = sighting
    const { lane, thread }               = spec.sky
    const { closes, opens, span, whole } = spec.ruler.playhead.light.spell(flight, sighting)
    const ground         = Ground.of(flight, network.plate)
    const [enter, leave] = ground.crossing
    const [x1, y1]       = ground.nadir(enter)
    const [x2, y2]       = ground.nadir(leave)
    const length         = Math.hypot(x2 - x1, y2 - y1)
    const [ux, uy]       = [(x2 - x1) / length, (y2 - y1) / length]
    const [first, last]  = ground.shown(layout.shown)
    const chord          = height / Math.abs(uy)
    const across         = width * (lane.from + lane.span * svg.clamp((x1 + x2) / 2 / network.plate.width))
    this.after  = whole + span
    this.closes = closes
    this.deg    = Math.atan2(uy, ux) / svg.DEGREE
    this.flight = flight
    this.from   = [across - ux * chord / 2, height / 2 - uy * chord / 2]
    this.opens  = opens
    this.reach  = Math.max(chord, (last - first) / layout.unit)
    this.exit   = chord / this.reach
    this.spare  = this.reach - chord
    this.thread = Math.max(this.spare, this.reach / (closes - opens) * spec.clock.speed * thread.seconds)
    this.to     = [this.from[0] + ux * this.reach, this.from[1] + uy * this.reach]
    this.#spec  = spec
  }

  /**
   * How far through its crossing the flare stands at `cycle`'s moment, in
   * thousandths of a day, at 0 where it is not crossing or no cycle runs.
   */
  moment(cycle?: Cycle): number {
    const flown = cycle ? cycle.flown(this.flight, this.after) : Infinity
    return flown >= this.opens && flown <= this.closes ? 1000 * (flown - this.opens) : 0
  }

  /**
   * How long the crossing runs, in the thousandths of a day `moment` counts.
   */
  get duration(): number {
    return 1000 * (this.closes - this.opens)
  }

  /**
   * The keyframes of each part of the flare, which stand from one fit to the next.
   */
  get frames(): Flared {
    const { burn, core, glint, thread } = this.#spec.sky
    const at    = this.exit * glint.at
    const open  = at - glint.rise
    const shut  = at + glint.fall
    const spent = `rotate(${glint.turn.to}deg) scale(${glint.spent})`
    const least = `rotate(${glint.turn.from}deg) scale(${glint.least})`
    return {
      core: [
        { offset: 0, opacity: core.start },
        { offset: at - core.lead, opacity: core.near },
        { offset: at, opacity: core.peak },
        { offset: shut, opacity: core.near },
        { offset: 1, opacity: core.end }
      ],
      rig: [
        { offset: 0, opacity: 0, transform: this.#placed(0) },
        { offset: burn.rise, opacity: 1, transform: this.#placed(burn.rise) },
        { offset: Math.min(this.exit, burn.fall), opacity: 1, transform: this.#placed(Math.min(this.exit, burn.fall)) },
        { offset: 1, opacity: 0, transform: this.#placed(1) }
      ],
      spike: [
        { offset: 0, opacity: 0, transform: least },
        { offset: open, opacity: 0, transform: least },
        { offset: at, opacity: 1, transform: 'rotate(0deg) scale(1)' },
        { offset: shut, opacity: 0, transform: spent },
        { offset: 1, opacity: 0, transform: spent }
      ],
      thread: [
        { offset: 0, opacity: thread.ink.start, transform: `scaleX(${thread.from})` },
        { offset: at, opacity: thread.ink.near, transform: `scaleX(${thread.near})` },
        { offset: 1, opacity: thread.ink.end, transform: `scaleX(${this.spare / this.thread})` }
      ]
    }
  }

  /**
   * The flare's place `share` of the way along its crossing, turned along its heading.
   */
  #placed(share: number): string {
    const [x, y] = svg.between(this.from, this.to, share)
    return `translate(${svg.fixed(x, 2)}px, ${svg.fixed(y, 2)}px) rotate(${svg.fixed(this.deg, 3)}deg)`
  }
}

/**
 * The stars of a card `size` in pixels, as the attributes of their marks, each
 * standing where the same seed puts it on any card and left out wherever it would
 * come within its clearance of a stretch in `clear`.
 */
export function stars([width, height]: svg.Point, clear: readonly Clear[], spec: Settling['sky']['stars'] = SETTLING.sky.stars): svg.Attributes[] {
  const next = randomLcg(spec.seed)
  return Array.from({ length: spec.count }, (_, order) => {
    const bright = order % spec.brightEvery === 0
    const [x, y] = [(next() - 0.5) * spec.tile + width / 2, (next() - 0.5) * spec.tile + height / 2]
    const [radius, ink] = [next(), next()]
    const r = bright ? spec.bright : svg.lerp(spec.radius.least, spec.radius.most, radius)
    return { order, r, x, y, ink: bright ? spec.brightInk : svg.lerp(spec.ink.least, spec.ink.most, ink) }
  }).flatMap(({ ink, order, r, x, y }) => {
    const reach = r + spec.clear
    const open  = x - r > 0 && y - r > 0 && x + r < width && y + r < height && !clear.some(box =>
      x + reach > box.left && x - reach < box.right && y + reach > box.top && y - reach < box.bottom)
    if (!open) return []
    const tint = order % spec.warmEvery === 0 ? 'cycle-star-warm' : order % spec.coolEvery === 0 ? 'cycle-star-cool' : 'cycle-star'
    return [{ class: of(tint), cx: svg.fixed(x, 1), cy: svg.fixed(y, 1), 'fill-opacity': svg.fixed(ink, 2), r: svg.fixed(r, 2) }]
  })
}
