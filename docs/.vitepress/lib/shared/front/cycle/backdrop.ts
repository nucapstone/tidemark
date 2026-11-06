import * as svg from '@tidemark/kit/drawing'

import { of }                  from '../../drawing/paint.ts'
import * as schedule           from '../../schedule/schedule.ts'
import { Ground }              from '../aloft/ground.ts'
import type { Light }          from '../aloft/light.ts'
import type { Flight }         from './flight.ts'
import type { Lighting }       from './frame.ts'
import type { Network }        from './network.ts'
import { type Card, SETTLING } from './schemas.ts'

/**
 * A pass's light beneath the card, the way its track leans on the plate in
 * degrees beside the share of its light it stands at.
 */
export interface Shone {
  bearing : number
  share   : number
}

/**
 * The box the card's sea is drawn in, `side` on a side, beside the two deeper
 * tints across its foot.
 */
const DEEP = {
  side   : 400,
  depths : [
    'M-10 250 C 90 220 160 300 260 262 S 380 210 410 236 L410 410 L-10 410 Z',
    'M-10 330 C 70 316 150 360 240 338 S 360 300 410 318 L410 410 L-10 410 Z'
  ]
}

/**
 * The card's sea beneath its words, flat as the plate's with two deeper tints
 * across its foot, under the light of each pass in `passes`, each leaning as
 * the pass's track leans on the plate, which `Ground.lean` measures from the
 * same track the plate projects its swaths from.
 */
export class Backdrop {
  readonly passes: readonly Shone[]

  constructor(passes: readonly Shone[] = []) {
    this.passes = passes
  }

  /**
   * The card's sea under `flight` alone at `share` of the light while the
   * plate's light holds still, leaning as its track leans across the plate.
   */
  static held(flight: Flight, { plate }: Network, share: number): Backdrop {
    return new Backdrop([{ bearing: Ground.of(flight, plate).lean(), share }])
  }

  /**
   * The card's sea under each pass the plate's light lights at the moment
   * `lighting` reads, at its share of the light times the share of the stretch
   * shown that its front has unrolled.
   */
  static laid(lighting: Lighting): Backdrop {
    return new Backdrop(lighting.network.flights.flatMap(flight => {
      const laid = lighting.spec.ruler.playhead.light.laid(flight, lighting)
      return laid ? [{ bearing: laid.ground.lean(lighting.layout.shown), share: laid.share * laid.unrolled }] : []
    }))
  }

  /**
   * The sea stretched to the card's own box, under each pass's two half swaths
   * lit across each half as `light` lights the plate's, in a box that keeps
   * its angles whatever the card's shape, inside the ids under `id`.
   */
  drawn(id: string, light: Light = SETTLING.ruler.playhead.light, spec: Card = SETTLING.card): string {
    const { at, km, most } = spec.light
    const kilometers       = (meters: number): number => meters / 1000 * km
    const inner            = kilometers(schedule.SWATH.inner)
    const outer            = kilometers(schedule.SWATH.outer)
    const halves           = [[`${id}-left`, at - outer, false], [`${id}-right`, at + inner, true]] as const
    const boxed            = (fit: string, marks: readonly string[]): string =>
      svg.root([0, 0, DEEP.side, DEEP.side], { height: '100%', preserveAspectRatio: fit, width: '100%' }, marks)
    const passes = this.passes.map(({ bearing, share }) => svg.el('g', {
      opacity   : svg.fixed(most * share, 3),
      transform : `rotate(${svg.fixed(bearing, 2)} ${at} ${DEEP.side / 2})`
    }, halves.map(([half, x]) => svg.el('rect', {
      fill   : `url(#${half})`,
      height : 2 * DEEP.side,
      width  : svg.fixed(outer - inner, 2),
      x      : svg.fixed(x, 2),
      y      : -DEEP.side / 2
    }))))
    return svg.el('svg', { 'aria-hidden': 'true', height: '100%', width: '100%' }, [
      boxed('none', [
        svg.el('rect', { class: of('terrain-sea'), height: DEEP.side, width: DEEP.side }),
        ...DEEP.depths.map(d => svg.el('path', { class: of('cycle-depth'), d }))
      ]),
      boxed('xMidYMid slice', [svg.el('g', { class: of('cycle-swath') }, [
        svg.el('defs', {}, halves.map(([half, , rightward]) => light.half(half, rightward))),
        ...passes
      ])])
    ])
  }
}
