import * as svg       from '@tidemark/kit/drawing'
import { smoothstep } from '@tidemark/kit/drawing'

import type { Flight }   from '../cycle/flight.ts'
import type { Lighting } from '../cycle/frame.ts'
import type { Network }  from '../cycle/network.ts'
import type { Named }    from '../cycle/plate.ts'
import type * as schemas from '../cycle/schemas.ts'
import * as aloft        from './aloft.ts'
import { Ground }        from './ground.ts'

/**
 * How a take unrolls each pass's half swaths, their light rising to its full
 * over the last `soft` of the plate's units behind their front and, once the
 * front has crossed the part of the plate a drawing shows, easing out over
 * `fade` days, about a second at the clock's speed, or longer where no pass
 * flies for a stretch, as the playhead's easing sets, reaching none where it
 * would stand at `least` of their light.
 */
interface Unrolling {
  fade  : number
  least : number
  soft  : number
}

export const UNROLLING: Unrolling = { fade: 1.6, least: 0, soft: 40 }

/**
 * How far along a pass's track its front stands `flown` days after the pass
 * flies, and how many days after the pass flies it stands `along` so far.
 */
interface Pace {
  along : (flown: number) => number
  flown : (along: number) => number
}

/**
 * A pass's half swaths as they stand unrolled at one moment, from `from` to
 * `to` along its track, its front standing at `front`, past `to` once it has
 * left the part of the plate a drawing shows, beside its ground and the share
 * of their light they stand at.
 */
interface Laid {
  flight : Flight
  from   : number
  front  : number
  ground : Ground
  share  : number
  to     : number
}

/**
 * The gradient a pass's half swaths rise along behind their front, beside the
 * paint that reads it.
 */
interface Rise {
  gradient : string
  paint    : string
}

/**
 * A pass's half swaths as they stand unrolled, beside the gradient they rise
 * along behind their front while it stands inside them.
 */
interface Risen extends Laid {
  rise: Rise | undefined
}

/**
 * A take whose craft unrolls each pass's two half swaths along its track the
 * way the pass flies, from where the track enters the part of the plate a
 * drawing shows, as one even light with no outline that rises softly behind
 * its front, the gap at nadir open between them. Their front crosses the
 * plate's own height at one pace, from the fan's lead before the pass flies
 * to the end of its spread after, and each place the pass covers takes its
 * ring as the front crosses it. Where two passes' half swaths meet, the light
 * stands as even as either alone.
 */
export class Unrolled extends aloft.Aloft {
  readonly unrolling: Unrolling

  constructor(unrolling: Unrolling = UNROLLING) {
    super()
    this.unrolling = unrolling
  }

  /**
   * When the front crosses `station`'s foot on the track, in days into the
   * cycle.
   */
  landing(network: Network, flight: Flight, station: string, spec: schemas.Settling): number {
    const ground = Ground.of(flight, network.plate)
    return flight.day + this.#pace(ground, spec).flown(ground.foot(network.plate.at(network.place(station))))
  }

  /**
   * How `flight`'s half swaths stand unrolled at the moment the lighting reads,
   * or nothing where none of them stands lit. The front runs on from where the
   * half swaths enter the part of the plate a drawing shows, and once its soft
   * rise has crossed that part, the light eases out as the playhead's easing
   * sets, over the take's fade at the least.
   */
  laid(flight: Flight, { cycle, layout, network, spec }: Lighting): Laid | undefined {
    const ground                = Ground.of(flight, network.plate)
    const pace                  = this.#pace(ground, spec)
    const [from, last]          = ground.shown(layout.shown)
    const { fade, least, soft } = this.unrolling
    const whole                 = pace.flown(last + soft)
    const span                  = this.easing(network, flight, { begins: whole, fade, rises: spec.fan.lead })
    const flown                 = this.flown(cycle, flight, whole + span)
    const front                 = pace.along(flown)
    const share                 = this.faded(1 - smoothstep((flown - whole) / span), least)
    const to                    = Math.min(last, front)
    return to > from && share > 0 ? { flight, from, front, ground, share, to } : undefined
  }

  /**
   * The light `passes` lay over the plate, each pass's two half swaths at the
   * share of the light it stands at, rising along its gradient where it rises,
   * and gathered so that where two meet, the light stands as even as either
   * alone.
   */
  light(passes: readonly Risen[]): string[] {
    return [
      svg.el('defs', {}, passes.flatMap(({ rise }) => rise?.gradient ?? [])),
      svg.el('g', { class: 'tm-cycle-light' }, passes.map(({ flight, from, ground, rise, share, to }) =>
        this.passed(flight, share, ground.stretch(from, to).map(outline =>
          svg.el('path', { d: svg.polygon(outline), ...rise ? { fill: rise.paint } : {} })))))
    ]
  }

  /**
   * The gradient a pass's half swaths rise along behind their front, from none
   * at the front to their full the take's soft stretch behind it, beside the
   * paint that reads it, or nothing once that stretch has passed the end of
   * the half swaths drawn.
   */
  rise({ flight, front, ground, to }: Laid, names: Named): Rise | undefined {
    const behind = front - this.unrolling.soft
    if (behind >= to) return undefined
    const id                   = aloft.partOf(names, 'front', flight.number)
    const [[x1, y1], [x2, y2]] = [ground.nadir(behind), ground.nadir(front)]
    const placed               = { gradientUnits: 'userSpaceOnUse', id, x1, x2, y1, y2 }
    const stops                = aloft.stopped('currentColor', [[0, 1], [1, 0]])
    const gradient             = svg.el('linearGradient', placed, stops)
    return { gradient, paint: `url(#${id})` }
  }

  swaths(lighting: Lighting, names: Named): string {
    const passes = this.unrolled(lighting, names)
    return this.painted(passes.length > 0 ? this.light(passes) : [])
  }

  /**
   * Every pass whose half swaths stand lit at the moment the lighting reads, as
   * they stand unrolled, beside the gradient each rises along under the ids
   * `names` gives the drawing.
   */
  unrolled(lighting: Lighting, names: Named): Risen[] {
    return lighting.network.flights.flatMap(flight => {
      const laid = this.laid(flight, lighting)
      return laid ? [{ ...laid, rise: this.rise(laid, names) }] : []
    })
  }

  /**
   * The front's pace along `ground`'s track, which crosses the plate's own
   * height at one pace from the fan's lead before the pass flies to the end of
   * its spread after.
   */
  #pace({ crossing: [enter, leave] }: Ground, { fan: { lead, spread } }: schemas.Settling): Pace {
    const speed = (leave - enter) / (lead + spread)
    return { along: flown => enter + speed * (flown + lead), flown: along => (along - enter) / speed - lead }
  }
}
