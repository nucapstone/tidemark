import * as svg from '@tidemark/kit/drawing'

import { of }                from '../../drawing/paint.ts'
import { CHART, type Chart } from '../../drawing/schemas.ts'
import * as gauges           from './stations.ts'

/**
 * The glyph the key shows for one mark, drawn as the map draws the gauge
 * itself.
 */
export function keyMark(mark: gauges.Mark): string {
  const sized  = CHART.pin
  const middle = [sized.key / 2, sized.key / 2] as const
  const root   = marked(mark)
  return svg.root([0, 0, sized.key, sized.key], { 'aria-hidden': 'true', ...root, class: `tr ${root.class}` }, [
    seat(middle, sized),
    stand(mark, middle, sized.mark)
  ])
}

/**
 * The mark a place takes, the cross turned onto its corner where NOAA has
 * removed any gauge standing there, and otherwise the mark of its standing.
 */
export const kindOf = (site: readonly gauges.Station[]): gauges.Mark =>
  site.some(one => one.retired) ? 'retired' : gauges.standingOf(site[0]!)

/**
 * A place's mark on its seat at `at`, drawn as the map draws a gauge, for a
 * drawing that sets places on a plate of its own, as a page draws it or as a
 * `file` `mise draw` writes.
 */
export const markAt = (kind: gauges.Mark, at: svg.Point, { pin: sized } = CHART, file = false): string =>
  svg.el('g', marked(kind, file), [seat(at, sized, file), stand(kind, at, sized.mark)])

/**
 * What a gauge's mark takes on its root, the tone of its kind and, wherever a
 * page draws it rather than a file `mise draw` writes, the gauge's own mark
 * beside a flag where NOAA has removed the gauge, which the site's sheet
 * reads.
 */
export const marked = (kind: gauges.Mark, file = false): Record<string, string> => file
  ? { class: of(gauges.toneOf(kind)) }
  : { class: `${of('gauge')} ${of(gauges.toneOf(kind))}`, ...kind === 'retired' ? { 'data-retired': '' } : {} }

/**
 * The seat a gauge stands on, which takes the drawings' halo in a file `mise
 * draw` writes and the gauge's own seat wherever a page draws it.
 */
export const seat = (at: svg.Point, sized: Chart['pin'], file = false): string =>
  svg.circle(at, sized.seat, { class: of(file ? 'halo' : 'seat') })

/**
 * The mark one kind of gauge carries, a cross where its vertical reference is
 * established, a ring where it is not, and the same cross turned onto its
 * corner where NOAA has removed the station. The map draws it at a position and
 * the key draws it in a glyph, so the two can never drift apart. The turn is
 * the drawings' own rule rather than an attribute, taken about the mark's own
 * center, which keeps all three inside the one seat and reading apart at the
 * size the key draws them, and keeps the turned cross on its seat wherever a
 * rule grows the mark about that same center.
 *
 * Args:
 *   kind   : Which of the three marks this gauge takes.
 *   center : Where the mark is drawn.
 *   reach  : How far the mark runs from its own center.
 */
export const stand = (kind: gauges.Mark, [x, y]: svg.Point, reach: number): string => kind === 'target'
  ? svg.circle([x, y], reach)
  : svg.el('path', {
    d: [svg.ticks([y], x - reach, reach * 2, false), svg.ticks([x], y - reach, reach * 2)].join(' '),
    ...kind === 'retired' ? { class: of('turned') } : {}
  })
