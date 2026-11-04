import * as svg from '@tidemark/kit/drawing'

import type { Flight }   from '../cycle/flight.ts'
import type { Lighting } from '../cycle/frame.ts'
import type { Network }  from '../cycle/network.ts'
import type { Named }    from '../cycle/plate.ts'
import type * as schemas from '../cycle/schemas.ts'
import * as aloft        from './aloft.ts'
import { Ground }        from './ground.ts'
import type { Terrain }  from './terrain.ts'

/**
 * A pass's half swaths as they stand unrolled at one moment, from `from` to
 * `to` along its track, its front standing at `front`, past `to` once it has
 * left the part of the plate a drawing shows, beside its ground, the share of
 * their light they stand at, and whether their light still rises behind the
 * front inside what is drawn.
 */
interface Laid {
  flight : Flight
  from   : number
  front  : number
  ground : Ground
  rising : boolean
  share  : number
  to     : number
}

/**
 * How a take lays each pass's light. Across each half swath, the light rises
 * from nothing at its inner edge to its full over `inner` of the half swath's
 * width and falls off toward its outer edge as the share of the way left there
 * raised to `falloff`, set as a gradient stopped at `stops` points across each
 * half. Along the track, it rises to that over the last `soft` of the plate's
 * units behind its front. Toward each edge of the part of the plate a drawing
 * shows, it fades out over `edge` of the plate's units. Once the front has
 * crossed that part, the light eases out over `fade` days, about a second at
 * the clock's speed, or longer where no pass flies for a stretch, as the
 * playhead's easing sets, reaching none where it would stand at `least`.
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
 * How far along a pass's track its front stands `flown` days after the pass
 * flies, and how many days after the pass flies it stands `along` so far.
 */
interface Pace {
  along : (flown: number) => number
  flown : (along: number) => number
}

/**
 * How the plate settles beneath the light, each ring easing in as the front
 * passes over it, drifting in from half a radius beyond its own, inking in a
 * fifth faster than it drifts, and wavering none, while the counts and the
 * close stand as they do beneath every take of the craft.
 */
const EASED: typeof aloft.SETTLES = {
  ...aloft.SETTLES,
  rings : { ...aloft.SETTLES.rings, drift: 0.5, ink: 1.2, waver: 0 }
}
/**
 * The settings every take lays each pass's light by, as `Laying` reads them.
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
 * Ink standing at `ends` at both ends of a gradient and at `middle` from
 * `share` of the way in from each, as each stop's offset beside its ink.
 */
const framed = (ends: number, middle: number, share: number): (readonly [number, number])[] =>
  [[0, ends], [share, middle], [1 - share, middle], [1, ends]]

/**
 * A take whose craft unrolls each pass's two half swaths along its track the
 * way the pass flies, from where the track enters the part of the plate a
 * drawing shows, lit over the water alone as light that falls off softly from
 * each half's inner edge toward its outer edge, the gap at nadir open between
 * them and no hard edge anywhere. Its front crosses the plate's own height at
 * one pace, from the fan's lead before the pass flies to the end of its spread
 * after, and each place the pass covers eases its ring in as the front crosses
 * it. Where two passes' half swaths meet, the light stands in one group.
 */
export class Lit extends aloft.Aloft {
  readonly laying: Laying

  constructor(laying: Laying = LAYING, terrain?: Terrain) {
    super(EASED, aloft.CRAFT, terrain)
    this.laying = laying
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
    const { fade, least, soft } = this.laying
    const whole                 = pace.flown(last + soft)
    const span                  = this.easing(network, flight, { begins: whole, fade, rises: spec.fan.lead })
    const flown                 = this.flown(cycle, flight, whole + span)
    const front                 = pace.along(flown)
    const share                 = this.faded(1 - svg.smoothstep((flown - whole) / span), least)
    const to                    = Math.min(last, front)
    const rising                = front - soft < to
    return to > from && share > 0 ? { flight, from, front, ground, rising, share, to } : undefined
  }

  /**
   * The share of the light standing `across` of the way from a half swath's
   * inner edge to its outer edge.
   */
  lit(across: number): number {
    const { falloff, inner } = this.laying
    return svg.smoothstep(across / inner) * (1 - across) ** falloff
  }

  swaths(lighting: Lighting, names: Named): string {
    const passes = lighting.network.flights.flatMap(flight => this.laid(flight, lighting) ?? [])
    if (passes.length === 0) return ''
    return this.painted([
      svg.el('defs', {}, [
        ...passes.flatMap(pass => [
          this.#across(aloft.partOf(names, pass.flight.number), pass.ground, lighting),
          this.#front(pass, lighting, names)
        ]),
        this.#water(lighting, names)
      ]),
      svg.el('g', { class: 'tm-cycle-glow', mask: `url(#${aloft.partOf(names, 'sea')})` },
        passes.map(pass => this.#pass(pass, names)))
    ])
  }

  /**
   * The gradient lighting a pass's whole swath across the track, named `id`,
   * from its left half's outer edge to its right half's along the line across
   * it in the middle of the stretch a drawing shows, dark across the gap at
   * nadir between them.
   */
  #across(id: string, ground: Ground, { layout: { shown } }: Lighting): string {
    const [from, to]                                         = ground.shown(shown)
    const [[leftInner, leftOuter], [rightInner, rightOuter]] = ground.across((from + to) / 2)
    const width  = svg.distance(leftOuter, rightOuter)
    const offset = (point: svg.Point): number => svg.distance(leftOuter, point) / width
    const shares = svg.range(0, 1, 1 / (this.laying.stops - 1))
    const lit    = [[offset(leftInner), 0], [offset(rightInner), 1]].flatMap(([inner, outer]) =>
      shares.map(share => [svg.lerp(inner!, outer!, share), this.lit(share)] as const))
    const [[x1, y1], [x2, y2]] = [leftOuter, rightOuter]
    return svg.el('linearGradient', { gradientUnits: 'userSpaceOnUse', id, x1, x2, y1, y2 },
      aloft.stopped('currentColor', lit.toSorted(([one], [other]) => one - other)))
  }

  /**
   * The mask a pass's light rises along behind its front, from none at the
   * front to all of it the take's soft stretch behind, or nothing where that
   * light has finished rising.
   */
  #front({ flight, front, ground, rising }: Laid, lighting: Lighting, names: Named): string {
    if (!rising) return ''
    const behind               = front - this.laying.soft
    const id                   = aloft.partOf(names, 'front', flight.number)
    const rise                 = `${id}-rise`
    const [[x1, y1], [x2, y2]] = [ground.nadir(behind), ground.nadir(front)]
    return [
      svg.el('linearGradient', { gradientUnits: 'userSpaceOnUse', id: rise, x1, x2, y1, y2 },
        aloft.stopped('#fff', [[0, 1], [1, 0]])),
      aloft.masked(lighting, id, bounds => [svg.el('rect', { ...bounds, fill: `url(#${rise})` })])
    ].join('')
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

  /**
   * A pass's light, rising behind its front while the front stands inside what
   * is drawn.
   */
  #pass({ flight, from, ground, rising, share, to }: Laid, names: Named): string {
    return this.passed(flight, share, [svg.el('path', {
      d    : svg.polygon(ground.outline(from, to)),
      fill : `url(#${aloft.partOf(names, flight.number)})`,
      ...rising ? { mask: `url(#${aloft.partOf(names, 'front', flight.number)})` } : {}
    })])
  }

  /**
   * The mask keeping the light to the water and off the edges of the part of
   * the plate a drawing shows: a white fill fading toward its top and foot,
   * beneath a black one rising toward its sides, beneath the land in black.
   */
  #water(lighting: Lighting, names: Named): string {
    const { edge }       = this.laying
    const { height }     = lighting.layout.shown
    const { width }      = lighting.network.plate
    const [down, across] = [aloft.partOf(names, 'sea', 'down'), aloft.partOf(names, 'sea', 'across')]
    return [
      svg.el('linearGradient', { id: down, x2: 0, y2: 1 },
             aloft.stopped('#fff', framed(0, 1, edge / height))),
      svg.el('linearGradient', { id: across }, aloft.stopped('#000', framed(1, 0, edge / width))),
      aloft.masked(lighting, aloft.partOf(names, 'sea'), bounds => [
        svg.el('rect', { ...bounds, fill: `url(#${down})` }),
        svg.el('rect', { ...bounds, fill: `url(#${across})` }),
        svg.el('use', { fill: '#000', href: `#${names.shore}` })
      ])
    ].join('')
  }
}
