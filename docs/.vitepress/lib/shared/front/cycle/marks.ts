import * as svg from '@tidemark/kit/drawing'

import { of }                              from '../../drawing/paint.ts'
import { CHART, type Chart }               from '../../drawing/schemas.ts'
import * as gauges                         from '../../gauges/map/stations.ts'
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
 * The attribute marking a part the moment lights, which its mark's paint reads,
 * or nothing where the part stands unlit.
 */
const lighting = (on: boolean): svg.Attributes => (on ? { 'data-on': '' } : {})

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
 * A strip of places in `slots` slots, each place's cell filled where it is lit
 * and an anchor's cell under a dot, and a short rule in each slot left over.
 */
export function strip(
  cells                           : readonly Cell[],
  slots                           : number,
  { anchor, cell, strip: across } : Card = SETTLING.card
): string {
  const step  = across / slots
  const drawn = Array.from({ length: slots }, (_, index) => {
    const middle = (index + 0.5) * step
    const one    = cells[index]
    const spare  = svg.level(8 + cell / 2, middle - 3, middle + 3)
    if (!one) return svg.el('path', { class: of('cycle-spare'), d: spare })
    const box = svg.el('rect', {
      class  : of('cycle-cell'),
      ...lighting(one.on),
      height : cell,
      rx     : 1.5,
      width  : svg.fixed(step - 3, 2),
      x      : svg.fixed(middle - step / 2 + 1.5, 2),
      y      : 8
    })
    return one.anchor ? box + svg.circle([middle, 3], anchor, { class: of('cycle-anchor'), ...lighting(one.on) }) : box
  })
  return svg.root([0, 0, across, cell + 10], { 'aria-hidden': 'true' }, drawn)
}

/**
 * A tick for every ring of the cycle, gathered by pass in the order `flights`
 * flies them and by place in the order each pass reaches them, each standing
 * taller and darker the more `lit` lights it, from 0 to 1.
 */
export function ticks(
  lit                    : readonly number[],
  flights                : readonly Flight[],
  { gap, ticks: across } : Card = SETTLING.card
): string {
  const step  = (across - gap * (flights.length - 1)) / lit.length
  const gaps  = flights.flatMap((flight, index) => flight.covers.map(() => index * gap))
  const drawn = lit.map((on, ring) => svg.el('rect', {
    class  : of('cycle-tick'),
    ...lighting(on > 0.5),
    height : svg.fixed(6 + 10 * on, 2),
    rx     : 1,
    width  : svg.fixed(step - 1.6, 2),
    x      : svg.fixed(ring * step + gaps[ring]!, 2),
    y      : svg.fixed(12 - 10 * on, 2)
  }))
  return svg.root([0, 0, across, 20], { 'aria-hidden': 'true' }, drawn)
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
