import { type VNode, h } from 'vue'

import type * as pass from '../../../lib/shared/heights/pass.ts'
import { HEIGHTS }    from '../../../lib/shared/heights/schemas.ts'
import * as svg       from '../../../lib/shared/svg.ts'

/**
 * Each uncertainty the panel draws, beside the name it carries beneath its bar
 * and the class that dashes it.
 */
const BARS = [
  ['bootstrap', 'tm-heights-bootstrap'],
  ['analytic', 'tm-heights-analytic'],
  ['swot', 'tm-heights-swot']
] as const

/**
 * A length in centimeters as the panel's scale writes it, as in `+0.5`.
 */
const CENTIMETERS = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, signDisplay: 'exceptZero' })

/**
 * The panel beside the scatter, every uncertainty of the height as a bar either
 * side of it on a scale `HEIGHTS.scatter.zoom` meters either way, in
 * centimeters, a bar reaching past the scale stopping at its edge.
 */
function panel(reduced: pass.Reduced): VNode[] {
  const { height, inset, panel: wide, width, zoom } = HEIGHTS.scatter
  const left = width - wide + 12
  const y    = (meters: number): number => svg.lerp(height - inset.bottom - 10, inset.top + 28, (meters + zoom) / (2 * zoom))
  return [
    h('rect', { class: 'tm-heights-panel', height: height - inset.top - inset.bottom + 12, width: wide - 20, x: left - 8, y: inset.top }),
    h('path', { class: 'tm-heights-axis', d: svg.plumb(left + 28, y(zoom), y(-zoom)) }),
    h('text', { 'class': 'tm-heights-label', 'text-anchor': 'middle', 'x': left + 28, 'y': inset.top + 14 }, 'cm'),
    ...svg.range(-zoom, zoom, zoom / 2).flatMap(meters => [
      h('path', { class: 'tm-heights-axis', d: svg.level(y(meters), left + 23, left + 28) }),
      h('text', { 'class': 'tm-heights-label', 'text-anchor': 'end', 'x': left + 18, 'y': y(meters) + 4 }, CENTIMETERS.format(meters * 100))
    ]),
    h('path', { class: 'tm-heights-height', d: svg.level(y(0), left + 28, width - 14) }),
    ...BARS.flatMap(([name, kind], place) => {
      const reach = reduced[name]
      if (reach === null) return []
      const x          = left + 64 + place * 60
      const [up, down] = [y(Math.min(reach, zoom)), y(-Math.min(reach, zoom))]
      return [
        h('path', { class: ['tm-heights-bar', kind], d: `${svg.plumb(x, up, down)} ${svg.level(up, x - 5, x + 5)} ${svg.level(down, x - 5, x + 5)}` }),
        h('text', { 'class': 'tm-heights-label', 'text-anchor': 'middle', 'x': x, 'y': height - inset.bottom + 14 }, name)
      ]
    })
  ]
}

/**
 * The height against distance, each usable sample within the radius as a bead
 * at its distance from the gauge and its height, on a scale reaching
 * `HEIGHTS.scatter.reach` meters either side of the pass's height, a bead past
 * it standing at the scale's edge. A bead the reduction keeps is filled, one it
 * drops is a ring in the ink, and the clipped reduction shades the band it
 * keeps. The pass's height runs across beside the spread dotted either side of
 * it, and the panel beside the scatter draws every uncertainty of the height.
 *
 * Args:
 *   usable  : The samples that meet every condition.
 *   reduced : The height they give.
 *   radius  : The search radius in meters, which the distance axis reaches.
 *   clipped : Whether the reduction drops the samples far from the median.
 */
export function heightAgainstDistance(
  usable  : readonly pass.Sample[],
  reduced : pass.Reduced,
  radius  : number,
  clipped : boolean
): VNode {
  const { bead, height, inset, panel: wide, reach, width } = HEIGHTS.scatter
  const right = width - wide - inset.right
  const x     = (meters: number): number => svg.lerp(inset.left, right, meters / radius)
  const y     = (meters: number): number => svg.lerp(height - inset.bottom, inset.top, (meters - reduced.height + reach) / (2 * reach))
  const held  = (meters: number): number => y(svg.clamp(meters, reduced.height - reach, reduced.height + reach))
  const level = (meters: number, kind: string): VNode => h('path', { class: kind, d: svg.level(y(meters), inset.left, right) })
  return h('svg', {
    'aria-label' : `Each usable sample's height against its distance from the gauge, about a height of ${reduced.height.toFixed(3)} m`,
    'class'      : 'tm-heights-scatter',
    'role'       : 'img',
    'viewBox'    : `0 0 ${width} ${height}`
  }, [
    ...clipped ? [h('rect', {
      class  : 'tm-heights-band',
      height : y(reduced.height - 2 * reduced.spread) - y(reduced.height + 2 * reduced.spread),
      width  : right - inset.left,
      x      : inset.left,
      y      : y(reduced.height + 2 * reduced.spread)
    })] : [],
    h('path', { class: 'tm-heights-axis', d: `${svg.level(height - inset.bottom, inset.left, right)} ${svg.plumb(inset.left, inset.top, height - inset.bottom)}` }),
    ...svg.range(0, radius, 1000).map(meters =>
      h('text', { 'class': 'tm-heights-label', 'text-anchor': 'middle', 'x': x(meters), 'y': height - inset.bottom + 18 }, `${meters / 1000} km`)),
    ...svg.range(-reach, reach, reach / 2).map(meters =>
      h('text', { 'class': 'tm-heights-label', 'text-anchor': 'end', 'x': inset.left - 6, 'y': y(reduced.height + meters) + 4 }, (reduced.height + meters).toFixed(2))),
    ...usable.map((sample, place) => h('circle', {
      class : reduced.kept[place] ? 'tm-heights-kept' : 'tm-heights-dropped',
      cx    : x(sample.distance),
      cy    : held(sample.height),
      r     : bead
    })),
    level(reduced.height + reduced.spread, 'tm-heights-spread'),
    level(reduced.height - reduced.spread, 'tm-heights-spread'),
    level(reduced.height, 'tm-heights-height'),
    h('text', { 'class': 'tm-heights-label', 'text-anchor': 'end', 'x': right, 'y': height - 2 }, 'Distance from the gauge'),
    ...panel(reduced)
  ])
}
