import { type VNode, h } from 'vue'

import type * as pass from '../../../lib/shared/heights/pass.ts'
import { HEIGHTS }    from '../../../lib/shared/heights/schemas.ts'
import * as svg       from '../../../lib/shared/svg.ts'

/**
 * Each row beneath the histogram, the name it carries, the reach it reads off
 * the height, and the class that dashes its bar.
 */
const ROWS = [
  ['spread', 'spread', 'tm-heights-interval tm-heights-wide'],
  ['bootstrap', 'bootstrap', 'tm-heights-interval'],
  ['analytic', 'analytic', 'tm-heights-interval tm-heights-analytic'],
  ['SWOT', 'swot', 'tm-heights-interval tm-heights-swot']
] as const

/**
 * The meters between the ticks on the height axis.
 */
const TICK = 0.1

/**
 * A length in meters as a row writes it, in centimeters to two places.
 */
const centimeters = (meters: number | null): string => meters === null ? 'none' : `${(meters * 100).toFixed(2)} cm`

/**
 * Where the plate draws, every height in pixels from the top, the samples
 * filling `plot` pixels below the inset from `top` to `base`, the histogram
 * from `bins` down to the height axis at `axis`, and the rows of the
 * uncertainties from `rows`, beside where a height `x` and a distance `y`
 * stand, on a scale reaching from `low` to `high`.
 */
interface Frame {
  axis   : number
  base   : number
  bins   : number
  height : number
  high   : number
  left   : number
  low    : number
  right  : number
  rows   : number
  top    : number
  x      : (meters: number) => number
  y      : (meters: number) => number
}

/**
 * Lays out the plate for `reduced` within `radius` meters of the gauge.
 */
function framed(reduced: pass.Reduced, radius: number): Frame {
  const { histogram, inset, plot, reach, row, width } = HEIGHTS.scatter
  const [left, right] = [inset.left, width - inset.right]
  const [low, high]   = [reduced.height - reach, reduced.height + reach]
  const top  = inset.top
  const base = top + plot
  const bins = base + 10
  const axis = bins + histogram
  const rows = axis + 56
  return {
    axis,
    base,
    bins,
    height : rows + 14 + ROWS.length * row + inset.bottom,
    high,
    left,
    low,
    right,
    rows,
    top,
    x      : meters => svg.lerp(left, right, (meters - low) / (2 * reach)),
    y      : meters => svg.lerp(top, base, meters / radius)
  }
}

/**
 * The rows beneath the height axis, the spread and every uncertainty of the
 * height as a bar either side of it on one scale of their own, the widest
 * reaching across the plot, each named on the left and read out in
 * centimeters on the right.
 */
function rowsOf(reduced: pass.Reduced, rows: number): (VNode | null)[] {
  const { inset, row, width } = HEIGHTS.scatter
  const [left, right] = [inset.left, width - inset.right]
  const middle  = (left + right) / 2
  const widest  = Math.max(...ROWS.map(([, key]) => reduced[key] ?? 0)) || 1
  const across  = (meters: number): number => meters / widest * (right - left) / 2
  const centers = ROWS.map((_, place) => rows + 14 + (place + 0.5) * row)
  return [
    h('text', { 'class': 'tm-heights-label', 'text-anchor': 'middle', 'x': middle, 'y': rows }, 'Either side of the height, on a scale of their own'),
    h('path', { class: 'tm-heights-height', d: svg.plumb(middle, centers[0]! - row / 2, centers.at(-1)! + row / 2) }),
    ...ROWS.flatMap(([name, key, kind], place) => {
      const reach  = reduced[key]
      const y      = centers[place]!
      const [a, b] = [middle - across(reach ?? 0), middle + across(reach ?? 0)]
      return [
        h('text', { 'class': 'tm-heights-label', 'text-anchor': 'end', 'x': left - 10, 'y': y + 4 }, name),
        reach === null ? null : h('path', {
          class : kind,
          d     : `${svg.level(y, a, b)} ${svg.plumb(a, y - 5, y + 5)} ${svg.plumb(b, y - 5, y + 5)}`
        }),
        h('text', { 'class': 'tm-heights-label', 'x': right + 10, 'y': y + 4 }, centimeters(reach))
      ]
    })
  ]
}

/**
 * The usable heights within the scale counted into bins `HEIGHTS.scatter.bin`
 * meters wide, from the scale's low end up.
 */
function binned(usable: readonly pass.Sample[], low: number): number[] {
  const { bin, reach } = HEIGHTS.scatter
  const counts = Array.from({ length: Math.round(2 * reach / bin) }, () => 0)
  for (const { height } of usable) {
    const at = Math.floor((height - low) / bin)
    if (at >= 0 && at < counts.length) counts[at]! += 1
  }
  return counts
}

/**
 * The histogram of the usable heights within the scale, its bars rising from
 * the height axis.
 */
function histogramOf(frame: Frame, usable: readonly pass.Sample[]): VNode[] {
  const { bin, histogram } = HEIGHTS.scatter
  const counts = binned(usable, frame.low)
  const most   = Math.max(...counts) || 1
  return counts.map((count, place) => h('rect', {
    class  : 'tm-heights-bin',
    height : count / most * histogram,
    width  : Math.max(frame.x(frame.low + bin) - frame.x(frame.low) - 1, 0.5),
    x      : frame.x(frame.low + place * bin),
    y      : frame.axis - count / most * histogram
  }))
}

/**
 * The height axis with its round ticks and title, the distance axis with a
 * label every kilometer, and the histogram's own label.
 */
function axes(frame: Frame, radius: number): VNode[] {
  const { histogram } = HEIGHTS.scatter
  const { axis, base, bins, left, right, top, x, y } = frame
  const ticked = svg.range(Math.ceil(frame.low / TICK) * TICK, frame.high, TICK)
  const middle = (top + base) / 2
  return [
    h('path', { class: 'tm-heights-axis', d: `${svg.level(axis, left, right)} ${svg.plumb(left, top, base)} ${svg.ticks(ticked.map(x), axis, 4)}` }),
    ...ticked.map(meters =>
      h('text', { 'class': 'tm-heights-label', 'text-anchor': 'middle', 'x': x(meters), 'y': axis + 18 }, meters.toFixed(1))),
    h('text', { 'class': 'tm-heights-label', 'text-anchor': 'middle', 'x': (left + right) / 2, 'y': axis + 36 }, 'Height above the ellipsoid, m'),
    ...svg.range(0, radius, 1000).map(meters =>
      h('text', { 'class': 'tm-heights-label', 'text-anchor': 'end', 'x': left - 8, 'y': y(meters) + 4 }, `${meters / 1000} km`)),
    h('text', { 'class': 'tm-heights-label', 'text-anchor': 'middle', 'transform': `rotate(-90 14 ${middle})`, 'x': 14, 'y': middle }, 'Distance from the gauge'),
    h('text', { 'class': 'tm-heights-label', 'text-anchor': 'end', 'x': left - 8, 'y': bins + histogram / 2 + 4 }, 'count')
  ]
}

/**
 * Each usable sample as a bead at its height and distance, filled where the
 * reduction keeps it and a ring where it drops it, or as an arrow at the
 * scale's edge, inside the plot, where its height falls past the scale, with the count past
 * each edge named above it.
 */
function beads(frame: Frame, usable: readonly pass.Sample[], reduced: pass.Reduced): (VNode | null)[] {
  const { left, right, top, x, y } = frame
  const past  = (side: number): number => usable.filter(sample => side < 0 ? sample.height < frame.low : sample.height > frame.high).length
  const arrow = (side: number, at: number): string => {
    const edge = side < 0 ? left + 9 : right - 9
    return `M${edge} ${at - 3.5} L${edge + 6 * side} ${at} L${edge} ${at + 3.5} Z`
  }
  const [below, above] = [past(-1), past(1)]
  return [
    ...usable.map((sample, place) => sample.height < frame.low || sample.height > frame.high
      ? h('path', { class: 'tm-heights-beyond', d: arrow(Math.sign(sample.height - reduced.height), y(sample.distance)) })
      : h('circle', { class: reduced.kept[place] ? 'tm-heights-kept' : 'tm-heights-dropped', cx: x(sample.height), cy: y(sample.distance), r: HEIGHTS.scatter.bead })),
    below ? h('text', { 'class': 'tm-heights-label', 'x': left, 'y': top - 5 }, `◂ ${below} below`) : null,
    above ? h('text', { 'class': 'tm-heights-label', 'text-anchor': 'end', 'x': right, 'y': top - 5 }, `${above} above ▸`) : null
  ]
}

/**
 * Each usable sample's height across the plate against its distance from the
 * gauge down it, on a scale reaching `HEIGHTS.scatter.reach` meters either
 * side of the pass's height, with a histogram of those heights beneath and an
 * arrow at the scale's edge for each sample past it. A bead the reduction
 * keeps is filled, one it drops is a ring in the ink, and the clipped
 * reduction shades the band it keeps. The pass's height runs down the plate
 * beside the spread dotted either side of it, and the rows at the bottom draw
 * the spread and every uncertainty of the height.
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
  const frame = framed(reduced, radius)
  const { axis, top, x } = frame
  const down = (meters: number, kind: string): VNode => h('path', { class: kind, d: svg.plumb(x(meters), top, axis) })
  const [from, to] = [x(reduced.height - 2 * reduced.spread), x(reduced.height + 2 * reduced.spread)]
  return h('svg', {
    'aria-label' : `Each usable sample's height against its distance from the gauge, about a height of ${reduced.height.toFixed(3)} m`,
    'class'      : 'tm-heights-scatter',
    'role'       : 'img',
    'viewBox'    : `0 0 ${HEIGHTS.scatter.width} ${frame.height}`
  }, [
    clipped ? h('rect', { class: 'tm-heights-band', height: axis - top, width: to - from, x: from, y: top }) : null,
    ...histogramOf(frame, usable),
    ...axes(frame, radius),
    ...beads(frame, usable, reduced),
    down(reduced.height - reduced.spread, 'tm-heights-spread'),
    down(reduced.height + reduced.spread, 'tm-heights-spread'),
    down(reduced.height, 'tm-heights-height'),
    ...rowsOf(reduced, frame.rows)
  ])
}
