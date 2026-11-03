import * as svg       from '@tidemark/kit/drawing'
import { smoothstep } from '@tidemark/kit/drawing'

import type { Flight }   from '../cycle/flight.ts'
import type { Lighting } from '../cycle/frame.ts'
import type { Named }    from '../cycle/plate.ts'
import * as aloft        from './aloft.ts'
import { Ground }        from './ground.ts'

/**
 * How a take feathers each pass's light. Across each half swath, the light
 * rises from nothing at its inner edge to its full over `inner` of the half
 * swath's width and falls off toward its outer edge as the share of the way
 * left there raised to `falloff`, set as a gradient stopped at `stops` points
 * across each half. Toward each edge of the part of the plate a drawing shows,
 * the light fades out over `edge` of the plate's units. A pass's light rises
 * over the `rise` days before it flies, stands for `hold` days as its rings
 * land, and recedes over `recede` days, or longer where no pass flies for a
 * stretch, as the playhead's easing sets, reaching none where it would stand at
 * `least` of its light.
 */
interface Feathering {
  edge    : number
  falloff : number
  hold    : number
  inner   : number
  least   : number
  recede  : number
  rise    : number
  stops   : number
}

export const FEATHERING: Feathering = {
  edge    : 22,
  falloff : 2.2,
  hold    : 0.4,
  inner   : 0.14,
  least   : 0,
  recede  : 1.4,
  rise    : 0.8,
  stops   : 9
}

/**
 * How the plate settles beneath the feathered light, each ring easing in as
 * the light stands over it, drifting in from half a radius beyond its own,
 * inking in a fifth faster than it drifts, and wavering none, while the counts
 * and the close stand as they do beneath every take of the craft.
 */
const EASED: typeof aloft.SETTLES = {
  ...aloft.SETTLES,
  rings : { ...aloft.SETTLES.rings, drift: 0.5, ink: 1.2, waver: 0 }
}

/**
 * A take whose craft lights each pass's two half swaths as light on the water
 * across the whole part of the plate a drawing shows, falling off softly from
 * each half's inner edge toward its outer edge, the gap at nadir open between
 * them and no hard edge anywhere. The light brightens as the craft nears the
 * pass's pin and recedes as it leaves, and each place the pass covers eases
 * its ring in as the light stands over it.
 */
export class Feathered extends aloft.Aloft {
  readonly feathering: Feathering

  constructor(feathering: Feathering = FEATHERING) {
    super(EASED)
    this.feathering = feathering
  }

  /**
   * How far `flight`'s light stands lit at the moment the lighting reads, from
   * none to all.
   */
  glow(flight: Flight, { cycle, network }: Lighting): number {
    const { hold, least, recede, rise } = this.feathering
    const easing                        = { begins: hold, fade: recede, rises: rise }
    const span                          = this.easing(network, flight, easing)
    const flown                         = this.flown(cycle, flight, hold + span)
    return this.faded(smoothstep((flown + rise) / rise) * (1 - smoothstep((flown - hold) / span)), least)
  }

  /**
   * The share of the light standing `across` of the way from a half swath's
   * inner edge to its outer edge.
   */
  lit(across: number): number {
    const { falloff, inner } = this.feathering
    return smoothstep(across / inner) * (1 - across) ** falloff
  }

  swaths(lighting: Lighting, names: Named): string {
    const { layout, network } = lighting
    const passes = network.flights.flatMap(flight => {
      const share = this.glow(flight, lighting)
      if (share <= 0) return []
      const ground         = Ground.of(flight, network.plate)
      const [enter, leave] = ground.shown(layout.shown)
      const id             = aloft.partOf(names, flight.number)
      const outline        = svg.polygon(ground.outline(enter, leave))
      const swath          = svg.el('path', { d: outline, fill: `url(#${id})` })
      const gradient       = this.#gradient(id, ground.across((enter + leave) / 2))
      return [{ gradient, pass: this.passed(flight, share, [swath]) }]
    })
    if (passes.length === 0) return ''
    return this.painted([
      svg.el('defs', {}, [...passes.map(({ gradient }) => gradient), this.#edged(lighting, names)]),
      svg.el('g', { class: 'tm-cycle-glow', mask: `url(#${aloft.partOf(names, 'feather')})` },
        passes.map(({ pass }) => pass))
    ])
  }

  /**
   * The mask fading the light toward each edge of the part of the plate a
   * drawing shows, a white fill fading toward its top and foot beneath a black
   * one rising toward its sides.
   */
  #edged(lighting: Lighting, names: Named): string {
    const { edge }       = this.feathering
    const { height }     = lighting.layout.shown
    const { width }      = lighting.network.plate
    const [down, across] = [aloft.partOf(names, 'feather', 'down'), aloft.partOf(names, 'feather', 'across')]
    return [
      svg.el('linearGradient', { id: down, x2: 0, y2: 1 },
             aloft.stopped('#fff', framed(0, 1, edge / height))),
      svg.el('linearGradient', { id: across }, aloft.stopped('#000', framed(1, 0, edge / width))),
      aloft.masked(lighting, aloft.partOf(names, 'feather'), bounds => [
        svg.el('rect', { ...bounds, fill: `url(#${down})` }),
        svg.el('rect', { ...bounds, fill: `url(#${across})` })
      ])
    ].join('')
  }

  /**
   * The gradient `id` lighting a pass's whole swath across the track, from its
   * left half's outer edge to its right half's along `across`, the two half
   * swaths' lines across the track, dark across the gap at nadir between them.
   */
  #gradient(id: string, across: ReturnType<Ground['across']>): string {
    const [[leftInner, leftOuter], [rightInner, rightOuter]] = across
    const width  = svg.distance(leftOuter, rightOuter)
    const offset = (point: svg.Point): number => svg.distance(leftOuter, point) / width
    const shares = svg.range(0, 1, 1 / (this.feathering.stops - 1))
    const lit    = [[offset(leftInner), 0], [offset(rightInner), 1]].flatMap(([inner, outer]) =>
      shares.map(share => [svg.lerp(inner!, outer!, share), this.lit(share)] as const))
    const [[x1, y1], [x2, y2]] = [leftOuter, rightOuter]
    return svg.el('linearGradient', { gradientUnits: 'userSpaceOnUse', id, x1, x2, y1, y2 },
      aloft.stopped('currentColor', lit.toSorted(([one], [other]) => one - other)))
  }
}

/**
 * Ink standing at `ends` at both ends of a gradient and at `middle` from
 * `share` of the way in from each, as each stop's offset beside its ink.
 */
const framed = (ends: number, middle: number, share: number): (readonly [number, number])[] =>
  [[0, ends], [share, middle], [1 - share, middle], [1, ends]]

