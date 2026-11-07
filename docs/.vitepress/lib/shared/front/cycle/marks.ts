import * as svg from '@tidemark/kit/drawing'

import { type Mark, of, opacityOf }        from '../../drawing/paint.ts'
import { CHART, type Chart }               from '../../drawing/schemas.ts'
import * as gauges                         from '../../gauges/map/stations.ts'
import { stopped }                         from '../aloft/swaths.ts'
import type { Flight }                     from './flight.ts'
import type { Cell }                       from './said.ts'
import { type Card, type Marks, SETTLING } from './schemas.ts'

/**
 * The corners of the arrow beside a pass flying north, which a pass flying
 * south turns upside down.
 */
const POINTED: readonly svg.Point[] = [[6, 1.5], [10.5, 10], [1.5, 10]]

/**
 * A mark of the key, drawn at the size a key sets it.
 */
const keyed = (marks: readonly string[]): string => svg.root([0, 0, 18, 18], { 'aria-hidden': 'true' }, marks)

/**
 * The attribute holding a mark at `share` of its ink, on a declared step where one fits.
 */
export const inkedAt = (share: number): svg.Attributes => ({ opacity: opacityOf(share) })

/**
 * The arrow beside a pass's number, pointing the way it flies.
 */
export function arrow(north: boolean): string {
  const corners = north ? POINTED : POINTED.map(([x, y]) => [x, 12 - y] as const)
  const path    = svg.el('path', { class: of('cycle-arrow'), d: svg.polygon(corners) })
  return svg.root([0, 0, 12, 12], { 'aria-hidden': 'true' }, [path])
}

/**
 * A place's dot, filled in the gauges' color where an agency has established
 * its elevation, open in that color where that elevation is the number sought,
 * and dashed in the faint gray where the gauge is retired.
 *
 * Args:
 *   kind       : The place's kind.
 *   at         : Where the dot stands.
 *   radius     : How far across the dot stands from its middle.
 *   attributes : Whatever else the dot carries.
 *   spec       : How heavy the dot's stroke is beside its radius.
 */
export function dot(
  kind       : gauges.Mark,
  at         : svg.Point,
  radius     : number,
  attributes : svg.Attributes = {},
  spec       : Marks          = SETTLING.marks
): string {
  const stroke = radius * spec.stroke
  return svg.circle(at, radius, {
    ...attributes,
    'class'        : of(`gauge-${kind}`),
    'stroke-width' : svg.fixed(stroke, 2),
    ...kind === 'retired' ? { 'stroke-dasharray': svg.fixed(stroke * 5 / 3, 2) } : {}
  })
}

/**
 * The dashed halo around a place no pass covers.
 */
export const gapAt = (at: svg.Point, radius: number, attributes: svg.Attributes = {}): string =>
  svg.circle(at, radius, { ...attributes, class: of('gap') })

/**
 * One ring a pass leaves on a place.
 */
export const ringAt = (at: svg.Point, radius: number, attributes: svg.Attributes = {}): string =>
  svg.circle(at, radius, { class: of('pass-ring'), ...attributes })

/**
 * The glyph a card sets for a place's rings, its dot ringed `count` times, the
 * outermost drawn heavier where it has just landed.
 */
export function ringsGlyph(kind: gauges.Mark, count: number, fresh = false): string {
  const rings = Array.from({ length: count }, (_, order) => ringAt([13, 13], 5.4 + 2.4 * order, {
    class: of(fresh && order === count - 1 ? 'cycle-fresh' : 'pass-ring')
  }))
  return svg.root([0, 0, 26, 26], { 'aria-hidden': 'true' }, [dot(kind, [13, 13], 2.6), ...rings])
}

/**
 * A place's dot standing on the seat the gauge map gives a pin a reader
 * reaches, the seat as much wider than the dot as the map's seat is than its
 * mark, both of which the sheet grows and paints in the gauges' hue.
 *
 * Args:
 *   at     : Where the dot stands.
 *   mark   : The dot as the plate draws it.
 *   radius : How far across the dot stands from its middle.
 *   pin    : The gauge map's pin, whose seat and mark set the seat's width.
 */
export const seated = (at: svg.Point, mark: string, radius: number, pin: Chart['pin'] = CHART.pin): string =>
  svg.el('g', { class: of('cycle-held') }, [
    svg.circle(at, radius * pin.seat / pin.mark, { class: of('cycle-seat') }),
    mark
  ])

/**
 * The gradient `id` down a drawing `height` high in the light's own hue, clear
 * at its top and its foot and full halfway down.
 */
function feathered(id: string, height: number): string {
  return svg.el('linearGradient', {
    class         : of('cycle-swath'),
    gradientUnits : 'userSpaceOnUse',
    id            : id,
    x1            : 0,
    x2            : 0,
    y1            : 0,
    y2            : height
  }, stopped('currentColor', [[0, 0], [0.5, 1], [1, 0]]))
}

/**
 * A strip as the attributes of its marks, the gradient feathering its stretch of
 * light, its height, the dots of its places, and, where they stand, the rail
 * joining them and the stretch of light.
 */
export interface Stripped {
  dots    : svg.Attributes[]
  feather : string
  height  : number
  rail?   : svg.Attributes
  reach?  : svg.Attributes
}

/**
 * The strip of a pass's places in `slots` slots across the card, each place a
 * dot on one line from the first to the last, an anchor's dot filled, each dot
 * grown as its ring lights it, under a stretch of light from the first place
 * to the last one lit, inked deeper the fresher the freshest ring stands above
 * the light a ring settles to, inside the ids under `id`.
 */
export function stripped(cells: readonly Cell[], slots: number, id: string, spec: Card = SETTLING.card): Stripped {
  const { dot: radius, glow, reach, settled, strip: height } = spec
  const fresh  = Math.max(0, ...cells.map(cell => (cell.lit - settled) / (1 - settled)))
  const middle = height / 2
  const at     = (index: number): string => svg.percent((index + 0.5) / slots)
  const lit    = cells.findLastIndex(cell => cell.lit > 0)
  const line   = (mark: Mark, to: number, attributes: svg.Attributes = {}): svg.Attributes =>
    ({ class: of(mark), ...attributes, x1: at(0), x2: at(to), y1: middle, y2: middle })
  return {
    feather : feathered(id, height),
    height  : height,
    dots    : cells.map((cell, index) => ({
      'class' : of('cycle-cell'),
      'cx'    : at(index),
      'cy'    : middle,
      'r'     : svg.fixed(radius * svg.lerp(glow.least, glow.most, cell.lit), 2),
      ...cell.anchor ? { 'data-anchor': '' } : {}
    })),
    ...cells.length > 1 ? { rail: line('cycle-rail', cells.length - 1) } : {},
    ...lit < 0 ? {} : {
      reach: line('cycle-reach', lit, {
        'stroke'         : `url(#${id})`,
        'stroke-opacity' : svg.fixed(svg.lerp(reach.least, reach.most, fresh), 3)
      })
    }
  }
}

/**
 * A stem for every ring of the cycle across the card, as the attributes of each,
 * gathered by pass in the order `flights` flies them and by place in the order
 * each pass reaches them, each standing taller and inked deeper the more `lit`
 * lights it, from 0 to 1.
 */
export function ticked(lit: readonly number[], flights: readonly Flight[], spec: Card = SETTLING.card): svg.Attributes[] {
  const { gap, inked, stem, ticks: height } = spec
  const step = (1 - gap * (flights.length - 1)) / lit.length
  const gaps = flights.flatMap((flight, index) => flight.covers.map(() => index * gap))
  return lit.map((on, ring) => {
    const x = svg.percent(ring * step + gaps[ring]! + step / 2)
    return {
      'class'          : of('cycle-tick'),
      'stroke-opacity' : svg.fixed(svg.lerp(inked.least, inked.most, on), 3),
      'x1'             : x,
      'x2'             : x,
      'y1'             : svg.fixed(height * (1 - svg.lerp(stem.least, stem.most, on)), 2),
      'y2'             : height
    }
  })
}

/**
 * The palette steps each hue of the key inks a row in, the step its mark takes
 * and the step its name takes, the gauges' celadon, the passes' apricot, and the
 * gap's gray beside the page's quieter words.
 */
const INKED = {
  apricot : { ink: 'apricot-shown', word: 'apricot-text' },
  celadon : { ink: 'celadon-shown', word: 'celadon-text' },
  muted   : { ink: 'muted-shown', word: 'quiet' }
} as const

/**
 * Each mark the plate draws, as its key names it, beside the palette steps its
 * row is inked in.
 */
export const KEY: readonly { inked: (typeof INKED)[keyof typeof INKED], mark: string, name: string }[] = [
  ...(['anchor', 'target'] as const).map(kind => ({
    inked : INKED.celadon,
    mark  : keyed([dot(kind, [9, 9], 3.6)]),
    name  : gauges.nameOf(kind)
  })),
  {
    inked : INKED.apricot,
    mark  : keyed([dot('target', [9, 9], 2.2), ringAt([9, 9], 5.2), ringAt([9, 9], 7.8)]),
    name  : 'Ring per pass'
  },
  {
    inked : INKED.muted,
    mark  : keyed([dot('target', [9, 9], 2.2), gapAt([9, 9], 6.6)]),
    name  : 'In the gap of every pass'
  },
  {
    inked : INKED.apricot,
    mark  : keyed([svg.el('path', { class: of('cycle-key-line'), d: 'M3 15 Q3 5 15 3' })]),
    name  : 'Pass reaching a gauge'
  }
]
