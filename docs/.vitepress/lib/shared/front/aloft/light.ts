import * as svg from '@tidemark/kit/drawing'

import { of }             from '../../drawing/paint.ts'
import type { Flight }    from '../cycle/flight.ts'
import type { Lighting }  from '../cycle/frame.ts'
import type { Network }   from '../cycle/network.ts'
import type { Named }     from '../cycle/plate.ts'
import type * as schemas from '../cycle/schemas.ts'
import { Ground }         from './ground.ts'

/**
 * A pass's half swaths as they stand unrolled at one moment, from `from` to
 * `to` along its track, its front standing at `front`, past `to` once it has
 * left the part of the plate a drawing shows, beside its ground, the share of
 * their light they stand at, the share of that part they have unrolled across,
 * and whether their light still rises behind the front inside what is drawn.
 */
interface Laid {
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
 * A gradient's stop, its offset along the gradient beside the share of its ink
 * it stands at.
 */
type Stop = readonly [offset: number, ink: number]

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
 * Ink standing at `ends` at both ends of a gradient and at `middle` from
 * `share` of the way in from each, as each stop's offset beside its ink.
 */
const framed = (ends: number, middle: number, share: number): Stop[] =>
  [[0, ends], [share, middle], [1 - share, middle], [1, ends]]

/**
 * The id a part of the light takes in a drawing, after the drawing's shore,
 * which a page holding two drawings keeps apart.
 */
const partOf = ({ shore }: Named, ...parts: readonly (number | string)[]): string =>
  [shore, ...parts].join('-')

/**
 * The mask `id` across the part of the plate a drawing shows, holding the
 * marks `drawn` lays across that part's box.
 */
function masked(
  { layout: { shown }, network: { plate } } : Lighting,
  id                                        : string,
  drawn                                     : (bounds: svg.Attributes) => readonly string[]
): string {
  const bounds = plate.part(shown)
  return svg.el('mask', { ...bounds, id, maskUnits: 'userSpaceOnUse' }, drawn(bounds))
}

/**
 * The stops of a gradient in `color`, each at its offset along the gradient
 * beside the share of its ink it stands at.
 */
export const stopped = (color: string, stops: readonly Stop[]): string[] =>
  stops.map(([offset, ink]) => svg.el('stop', {
    'offset'       : svg.percent(offset),
    'stop-color'   : color,
    'stop-opacity' : svg.fixed(ink, 3)
  }))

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
  readonly laying: Laying

  constructor(laying: Laying = LAYING) {
    this.laying = laying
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
   * The gradient lighting one half swath across its width as the plate lights
   * it, named `id`, rising from the half's inner edge and falling off toward
   * its outer edge, the inner edge on the left where `rightward` and on the
   * right otherwise.
   */
  half(id: string, rightward: boolean): string {
    const shares = svg.range(0, 1, 1 / (this.laying.stops - 1))
    return svg.el('linearGradient', { id, x1: Number(!rightward), x2: Number(rightward), y1: 0, y2: 0 },
      stopped('currentColor', shares.map(share => [share, this.lit(share)])))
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
    const passes = lighting.network.flights.flatMap(flight => this.laid(flight, lighting) ?? [])
    if (passes.length === 0) return ''
    return svg.el('g', { class: of('cycle-swath') }, [
      svg.el('defs', {}, [
        ...passes.flatMap(pass => [
          this.#across(partOf(names, pass.flight.number), pass.ground, lighting),
          this.#front(pass, lighting, names)
        ]),
        this.#water(lighting, names)
      ]),
      svg.el('g', { class: of('cycle-glow'), mask: `url(#${partOf(names, 'sea')})` },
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
      stopped('currentColor', lit.toSorted(([one], [other]) => one - other)))
  }

  /**
   * The mask a pass's light rises along behind its front, from none at the
   * front to all of it the laying's soft stretch behind, or nothing where that
   * light has finished rising.
   */
  #front({ flight, front, ground, rising }: Laid, lighting: Lighting, names: Named): string {
    if (!rising) return ''
    const behind               = front - this.laying.soft
    const id                   = partOf(names, 'front', flight.number)
    const rise                 = `${id}-rise`
    const [[x1, y1], [x2, y2]] = [ground.nadir(behind), ground.nadir(front)]
    return [
      svg.el('linearGradient', { gradientUnits: 'userSpaceOnUse', id: rise, x1, x2, y1, y2 },
        stopped('#fff', [[0, 1], [1, 0]])),
      masked(lighting, id, bounds => [svg.el('rect', { ...bounds, fill: `url(#${rise})` })])
    ].join('')
  }

  /**
   * A pass's light under the way it flies and its number, standing at its share
   * and rising behind its front while the front stands inside what is drawn.
   */
  #pass({ flight, from, ground, rising, share, to }: Laid, names: Named): string {
    return svg.el('g', {
      'class'     : flight.hue,
      'data-pass' : flight.number,
      ...share < 1 ? { opacity: svg.fixed(share, 3) } : {}
    }, [svg.el('path', {
      d    : svg.polygon(ground.outline(from, to)),
      fill : `url(#${partOf(names, flight.number)})`,
      ...rising ? { mask: `url(#${partOf(names, 'front', flight.number)})` } : {}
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
    const [down, across] = [partOf(names, 'sea', 'down'), partOf(names, 'sea', 'across')]
    return [
      svg.el('linearGradient', { id: down, x2: 0, y2: 1 }, stopped('#fff', framed(0, 1, edge / height))),
      svg.el('linearGradient', { id: across }, stopped('#000', framed(1, 0, edge / width))),
      masked(lighting, partOf(names, 'sea'), bounds => [
        svg.el('rect', { ...bounds, fill: `url(#${down})` }),
        svg.el('rect', { ...bounds, fill: `url(#${across})` }),
        svg.el('use', { fill: '#000', href: `#${names.shore}` })
      ])
    ].join('')
  }
}
