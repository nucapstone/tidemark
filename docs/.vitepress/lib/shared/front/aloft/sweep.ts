import * as svg from '@tidemark/kit/drawing'

import type { Flight }   from '../cycle/flight.ts'
import type { Lighting } from '../cycle/frame.ts'
import type { Network }  from '../cycle/network.ts'
import type { Ruler }    from '../cycle/ruler.ts'
import { Aloft }         from './aloft.ts'
import { Ground }        from './ground.ts'

/**
 * How a sweep runs. Its bar crosses the plate's own height in `run` days,
 * passing the plate's middle on the day its pass flies, as a line across each
 * half swath `bar` pixels wide beside a dot of radius `dot` on the track. The
 * wake behind it runs `tail` of the plate's units back along the track and
 * follows the bar off the plate. The tether, `tether` pixels wide, leaves the
 * craft `lift` pixels above its middle.
 */
interface Sweeping {
  bar    : number
  dot    : number
  lift   : number
  run    : number
  tail   : number
  tether : number
}

export const SWEEPING: Sweeping = { bar: 2.4, dot: 2.8, lift: 5, run: 0.8, tail: 70, tether: 0.9 }

/**
 * Where a sweep's bar stands at one moment, how far along its pass's track,
 * beside the pass's ground and how far along it the part of the plate a
 * drawing shows begins and ends.
 */
interface Swept {
  at     : number
  ground : Ground
  shown  : readonly [enter: number, leave: number]
}

/**
 * A take whose craft sweeps each pass over the coast as the satellite flies
 * it: a bar across both half swaths, the gap at nadir open between them, runs
 * along the pass's ground track the way the pass flies, its two half swaths
 * lit in a wake behind it, and each place the pass covers takes its ring as
 * the bar crosses it. A tether runs from the craft on the ruler to the bar's
 * middle on the track, in place of the fan.
 */
export class Sweep extends Aloft {
  readonly paint = 'sweep'
  readonly sweeping: Sweeping

  constructor(sweeping: Sweeping = SWEEPING) {
    super()
    this.sweeping = sweeping
  }

  /**
   * When the bar crosses `station`, in days into the cycle, as the bar passes
   * the plate's middle on the day the pass flies.
   */
  landing(network: Network, flight: Flight, station: string): number {
    const ground            = Ground.of(flight, network.plate)
    const { middle, speed } = this.#pace(ground)
    return flight.day + (ground.foot(network.place(station)) - middle) / speed
  }

  swaths(lighting: Lighting): string {
    const { bar, dot, tail } = this.sweeping
    const swept = lighting.network.flights.flatMap(flight => {
      const sweep = this.#swept(flight, lighting)
      if (!sweep) return []
      const { at, ground, shown: [enter, leave] } = sweep
      const wakes  = ground.stretch(Math.max(enter, at - tail), Math.min(at, leave))
        .map(outline => svg.el('path', { class: 'tm-cycle-wake', d: svg.polygon(outline) }))
      const flying = at < leave
        ? [
            ...ground.across(at).map(([from, to]) =>
              svg.el('path', { 'class': 'tm-cycle-bar', 'd': svg.trail([from, to]), 'stroke-width': bar })),
            svg.circle(ground.nadir(at), dot * lighting.layout.unit, { class: 'tm-cycle-nadir' })
          ]
        : []
      return [this.passed(flight, 1, [...wakes, ...flying])]
    })
    return this.painted(swept)
  }

  /**
   * A tether from the craft on `ruler` to the middle of each bar crossing the
   * part of the plate a drawing shows, leaving the craft upright and bending
   * toward the bar as the fan's lines bend toward a place.
   */
  tied(lighting: Lighting, ruler: Ruler): string {
    const { cycle, layout, network, spec } = lighting
    const [x, y]                           = this.stands(ruler, cycle)
    const from                             = layout.ruled([x, y - this.sweeping.lift])
    const tethers = network.flights.flatMap(flight => {
      const sweep = this.#swept(flight, lighting)
      if (!sweep || sweep.at >= sweep.shown[1]) return []
      const to   = layout.placed(sweep.ground.nadir(sweep.at))
      const turn = [from[0], svg.lerp(to[1], from[1], spec.fan.bend)] as const
      return [svg.el('path', {
        'class'        : 'tm-cycle-tether',
        'd'            : `M${svg.xy(from)} Q${svg.xy(turn)} ${svg.xy(to)}`,
        'stroke-width' : this.sweeping.tether
      })]
    })
    return this.painted(tethers)
  }

  /**
   * How far along `ground`'s track its bar stands at the plate's middle, and
   * how far along the track it runs in a day, crossing the plate's own height
   * in the sweep's `run` days.
   */
  #pace({ crossing: [enter, leave] }: Ground): { middle: number, speed: number } {
    return { middle: (enter + leave) / 2, speed: (leave - enter) / this.sweeping.run }
  }

  /**
   * Where `flight`'s bar stands at the moment the lighting reads, or nothing
   * where it has yet to reach the part of the plate a drawing shows or its
   * wake has left it.
   */
  #swept(flight: Flight, { cycle, layout, network }: Lighting): Swept | undefined {
    const ground            = Ground.of(flight, network.plate)
    const { middle, speed } = this.#pace(ground)
    const shown             = ground.shown(layout.shown)
    const gone              = (shown[1] + this.sweeping.tail - middle) / speed
    const at                = middle + cycle.flown(flight, gone) * speed
    return at > shown[0] && at - this.sweeping.tail < shown[1] ? { at, ground, shown } : undefined
  }
}

