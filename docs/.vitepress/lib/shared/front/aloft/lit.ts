import * as svg       from '@tidemark/kit/drawing'
import { smoothstep } from '@tidemark/kit/drawing'

import { of }            from '../../drawing/paint.ts'
import type { Cycle }    from '../cycle/cycle.ts'
import type { Flight }   from '../cycle/flight.ts'
import type { Lighting } from '../cycle/frame.ts'
import { Aloft }         from './aloft.ts'
import { Ground }        from './ground.ts'

/**
 * How a take lights a pass's half swaths whole: they rise over `rise` days
 * from when the pass's lines set off, stand until its last ring lands, and
 * fade over `fade` days after, standing unlit wherever they would stand at
 * less than `least` of their light.
 */
/**
 * What draws a take's marks for `flight` over the stretch of its track a
 * drawing shows, from `enter` to `leave` along it.
 */
type Drawn = (flight: Flight, ground: Ground, enter: number, leave: number) => string[]

interface Rising {
  fade  : number
  least : number
  rise  : number
}

export const RISING: Rising = { fade: 0.35, least: 0.2, rise: 0.5 }

/**
 * A take whose craft lights each pass's two half swaths whole across the part
 * of the plate a drawing shows while the pass flies, beside its dashed track
 * in the gap at nadir, one pass at a time.
 */
export abstract class Lit extends Aloft {
  readonly rising: Rising

  constructor(rising: Rising = RISING) {
    super()
    this.rising = rising
  }

  /**
   * How far `flight`'s half swaths stand lit at the moment `cycle`, from none
   * to all. They rise from when the pass's lines set off, stand lit until its
   * last ring lands, and fade after, or give way over the same rise as the
   * next pass's rise where that comes sooner, so one pass's half swaths stand
   * at a time.
   */
  lit(cycle: Cycle, flight: Flight, { fan: { lead, spread } }: Lighting['spec']): number {
    const { fade, least, rise } = this.rising
    const flown                 = cycle.flown(flight, spread + fade)
    const rises                 = (after: number): number => smoothstep((flown - after + lead) / rise)
    const handed                = rises(apart(cycle, flight))
    const leaves                = Math.max(smoothstep((flown - spread) / fade), handed)
    const share                 = rises(0) * (1 - leaves)
    return share < least ? 0 : share
  }

  /**
   * Each pass the take lights at the moment the lighting reads, as lit as the
   * pass stands: its dashed track in the gap beneath the marks `drawn` sets
   * over the stretch of the track a drawing shows, from `enter` to `leave`
   * along it.
   */
  lighted({ cycle, layout, network, spec }: Lighting, drawn: Drawn): string[] {
    return network.flights.flatMap(flight => {
      const share = this.lit(cycle, flight, spec)
      if (share <= 0) return []
      const ground         = Ground.of(flight, network.plate)
      const [enter, leave] = ground.shown(layout.shown)
      const tracked        = svg.trail(ground.tracked(enter, leave))
      const track          = svg.el('path', { class: of('track'), d: tracked })
      return [this.passed(flight, share, [track, ...drawn(flight, ground, enter, leave)])]
    })
  }
}

/**
 * How many days after `flight` the pass after it flies, reading the cycle as a
 * loop.
 */
function apart({ network: { flights, length } }: Cycle, flight: Flight): number {
  const next = flights[(flights.indexOf(flight) + 1) % flights.length]!
  return (next.day - flight.day + length) % length
}
