import * as svg from '@tidemark/kit/drawing'

import type { Flight }     from '../cycle/flight.ts'
import type { Lighting }   from '../cycle/frame.ts'
import type { Network }    from '../cycle/network.ts'
import type { Named }      from '../cycle/plate.ts'
import type * as schemas   from '../cycle/schemas.ts'
import { Ground }          from './ground.ts'
import { Swaths } from './swaths.ts'

/**
 * A pass's half swaths as they stand unrolled at one moment, from `from` to
 * `to` along its track, its front standing at `front`, past `to` once it has
 * left the part of the plate a drawing shows, beside its ground, the share of
 * their light they stand at, the share of that part they have unrolled across,
 * and whether their light still rises behind the front inside what is drawn.
 */
export interface Laid {
  flight   : Flight
  from     : number
  front    : number
  ground   : Ground
  rising   : boolean
  share    : number
  to       : number
  unrolled : number
}

/**
 * What a pass's light reads without the moment, the plate's layout, the network,
 * and the settings.
 */
export type Sighting = Omit<Lighting, 'cycle'>

/**
 * The days a pass's light keeps to, counted from the pass's flying and below
 * zero before it: its front sets off across the part of the plate a drawing
 * shows at `opens`, leaves it at `closes`, has its soft rise clear of it at
 * `whole`, and eases out over the `span` days after that.
 */
export interface Spell {
  closes : number
  opens  : number
  span   : number
  whole  : number
}

/**
 * How each pass's light is laid. Across each half swath, the light rises from
 * nothing at its inner edge to its full over `inner` of the half swath's width
 * and falls off toward its outer edge as the share of the way left there raised
 * to `falloff`, set as a gradient stopped at `stops` points across each half.
 * Along the track, it rises to that over the last `soft` of the plate's units
 * behind its front. Toward each edge of the part of the plate a drawing shows,
 * it fades out over `edge` of the plate's units. Once the front has crossed
 * that part, the light eases out over `fade` days, about a second at the
 * clock's speed, or longer where no pass flies for a stretch, reaching none
 * where it would stand at `least`.
 */
interface Laying {
  edge    : number
  fade    : number
  falloff : number
  inner   : number
  least   : number
  soft    : number
  stops   : number
}

/**
 * The settings each pass's light is laid by, as `Laying` reads them.
 */
export const LAYING: Laying = {
  edge    : 22,
  fade    : 1.6,
  falloff : 2.2,
  inner   : 0.14,
  least   : 0,
  soft    : 40,
  stops   : 9
}

/**
 * Each pass's two half swaths unrolled along its track the way the pass flies,
 * from where the track enters the part of the plate a drawing shows, in the
 * paint the drawings' sheet gives the swaths. They are lit over the water alone,
 * beneath the coast's pen line, as light that falls off softly from each half's
 * inner edge toward its outer edge, the gap at nadir open between them and no
 * hard edge anywhere. The front crosses the plate's own height at one pace, from
 * the front's lead before the pass flies to the end of its spread after, and
 * each place the pass covers eases its ring in as the front crosses it. Where
 * two passes' half swaths meet, the light stands in one group.
 */
export class Light {
  readonly laying : Laying
  readonly marks  : Swaths

  constructor(laying: Laying = LAYING) {
    this.laying = laying
    this.marks  = new Swaths(this)
  }

  /**
   * How many days `flight`'s light takes to ease out once it begins to,
   * `begins` days after the pass flies, the fade it eases out over at the
   * least, or on until half a fade after the next pass's light rises, `rises`
   * days before that pass flies, where that runs longer, so the plate eases on
   * through a stretch where no pass flies.
   */
  easing(network: Network, flight: Flight, begins: number, rises: number): number {
    const { fade }   = this.laying
    const { length } = network
    const quiet      = (network.after(flight).day - flight.day + length) % length
    return Math.max(fade, quiet - rises - begins + fade / 2)
  }

  /**
   * The days around `flight`'s flying its light keeps to on the part of the
   * plate a drawing shows, as `Spell` sets them out.
   */
  spell(flight: Flight, { layout, network, spec }: Sighting): Spell {
    const pace          = Ground.of(flight, network.plate).paced(spec.front)
    const [first, last] = Ground.of(flight, network.plate).shown(layout.shown)
    const whole         = pace.flown(last + this.laying.soft)
    return {
      closes : pace.flown(last),
      opens  : pace.flown(first),
      span   : this.easing(network, flight, whole, spec.front.lead),
      whole
    }
  }

  /**
   * How `flight`'s half swaths stand unrolled at the moment the lighting reads,
   * or nothing where none of them stands lit. The front runs on from where the
   * half swaths enter the part of the plate a drawing shows, and once its soft
   * rise has crossed that part, the light eases out, reaching none where it
   * would stand at the least the laying sets.
   */
  laid(flight: Flight, { cycle, layout, network, spec }: Lighting): Laid | undefined {
    const ground          = Ground.of(flight, network.plate)
    const pace            = ground.paced(spec.front)
    const [from, last]    = ground.shown(layout.shown)
    const { least, soft } = this.laying
    const whole           = pace.flown(last + soft)
    const span            = this.easing(network, flight, whole, spec.front.lead)
    const flown           = cycle.flown(flight, whole + span)
    const front           = pace.along(flown)
    const share           = svg.clamp((1 - svg.smoothstep((flown - whole) / span) - least) / (1 - least))
    const to              = Math.min(last, front)
    const rising          = front - soft < to
    const unrolled        = (to - from) / (last - from)
    return to > from && share > 0 ? { flight, from, front, ground, rising, share, to, unrolled } : undefined
  }

  /**
   * When the front crosses `station`'s foot on the track, in days into the
   * cycle.
   */
  landing(network: Network, flight: Flight, station: string, spec: schemas.Settling): number {
    const ground = Ground.of(flight, network.plate)
    return flight.day + ground.paced(spec.front).flown(ground.foot(network.place(station)))
  }

  /**
   * The share of the light standing `across` of the way from a half swath's
   * inner edge to its outer edge.
   */
  lit(across: number): number {
    const { falloff, inner } = this.laying
    return svg.smoothstep(across / inner) * (1 - across) ** falloff
  }

  /**
   * Each pass's two half swaths over the coast at one moment, drawn across the
   * part of the plate a drawing shows, inside the ids `names` gives the
   * drawing.
   */
  swaths(lighting: Lighting, names: Named): string {
    return this.marks.drawn(lighting, names)
  }
}
