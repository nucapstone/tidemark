import * as svg       from '@tidemark/kit/drawing'
import { type VNode } from 'vue'

import * as pass   from '../../../lib/shared/heights/pass.ts'
import { HEIGHTS } from '../../../lib/shared/heights/schemas.ts'
import { LOOK }    from '../../shared/drawn.tsx'
import { PARTS }   from './parts.ts'

/**
 * Each row beneath the histogram, the name it carries, the reach it reads off
 * the height, and the class that dashes its bar.
 */
const ROWS = [
  ['spread', 'spread', PARTS.wide()],
  ['bootstrap', 'bootstrap', PARTS.interval()],
  ['analytic', 'analytic', PARTS.analytic()],
  ['SWOT', 'swot', PARTS.swot()]
] as const

/**
 * The meters between the ticks on the height axis.
 */
const TICK = 0.1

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
    <text class={LOOK.label()} text-anchor='middle' x={middle} y={rows}>
      Either side of the height, on a scale of their own
    </text>,
    <path class={PARTS.height()} d={svg.plumb(middle, centers[0]! - row / 2, centers.at(-1)! + row / 2)} />,
    ...ROWS.flatMap(([name, key, kind], place) => {
      const reach  = reduced[key]
      const y      = centers[place]!
      const [a, b] = [middle - across(reach ?? 0), middle + across(reach ?? 0)]
      return [
        <text class={LOOK.label()} text-anchor='end' x={left - 10} y={y + 4}>{name}</text>,
        reach === null ? null : (
          <path
            class={kind}
            d={`${svg.level(y, a, b)} ${svg.plumb(a, y - 5, y + 5)} ${svg.plumb(b, y - 5, y + 5)}`}
            data-interval={key}
          />
        ),
        <text class={LOOK.label()} x={right + 10} y={y + 4}>{pass.centimeters(reach)}</text>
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
  return counts.map((count, place) => (
    <rect
      class={PARTS.bin()}
      {...svg.formatted({
        height : count / most * histogram,
        width  : Math.max(frame.x(frame.low + bin) - frame.x(frame.low) - 1, 0.5),
        x      : frame.x(frame.low + place * bin),
        y      : frame.axis - count / most * histogram
      })}
    />
  ))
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
    <path
      class={PARTS.axis()}
      d={`${svg.level(axis, left, right)} ${svg.plumb(left, top, base)} ${svg.ticks(ticked.map(x), axis, 4)}`}
    />,
    ...ticked.map(meters => (
        <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(meters))} y={svg.fmt(axis + 18)}>
          {meters.toFixed(1)}
        </text>
      )),
    <text class={LOOK.label()} text-anchor='middle' x={svg.fmt((left + right) / 2)} y={axis + 36}>
      Height above the ellipsoid, m
    </text>,
    ...svg.range(0, radius, 1000).map(meters => (
        <text class={LOOK.label()} text-anchor='end' x={svg.fmt(left - 8)} y={svg.fmt(y(meters) + 4)}>
          {`${meters / 1000} km`}
        </text>
      )),
    <text
      class={LOOK.label()}
      text-anchor='middle'
      transform={`rotate(-90 14 ${svg.fmt(middle)})`}
      x={14}
      y={svg.fmt(middle)}
    >
      Distance from the gauge
    </text>,
    <text class={LOOK.label()} text-anchor='end' x={left - 8} y={svg.fmt(bins + histogram / 2 + 4)}>
      count
    </text>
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
    return svg.polygon([[edge, at - 3.5], [edge + 6 * side, at], [edge, at + 3.5]])
  }
  const [below, above] = [past(-1), past(1)]
  return [
    ...usable.map((sample, place) => sample.height < frame.low || sample.height > frame.high
      ? <path
          class={PARTS.beyond()}
          d={arrow(Math.sign(sample.height - reduced.height), y(sample.distance))}
        />
      : (
        <circle
          class={reduced.kept[place] ? PARTS.kept() : PARTS.dropped()}
          cx={svg.fmt(x(sample.height))}
          cy={svg.fmt(y(sample.distance))}
          data-dropped={svg.flag(!reduced.kept[place])}
          r={HEIGHTS.scatter.bead}
        />
      )),
    below ? <text class={LOOK.label()} x={left} y={top - 5}>{`◂ ${below} below`}</text> : null,
    above ? <text class={LOOK.label()} text-anchor='end' x={right} y={top - 5}>{`${above} above ▸`}</text> : null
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
  const down = (meters: number, kind: string): VNode => (
    <path class={kind} d={svg.plumb(x(meters), top, axis)} />
  )
  const [from, to] = [x(reduced.height - 2 * reduced.spread), x(reduced.height + 2 * reduced.spread)]
  return (
    <svg
      aria-label={`Each usable sample's height against its distance from the gauge, about a height of ${reduced.height.toFixed(3)} m`}
      role='img'
      viewBox={`0 0 ${HEIGHTS.scatter.width} ${frame.height}`}
    >
      {clipped ? <rect class={PARTS.band()} height={axis - top} width={to - from} x={from} y={top} /> : null}
      {histogramOf(frame, usable)}
      {axes(frame, radius)}
      {beads(frame, usable, reduced)}
      {down(reduced.height - reduced.spread, PARTS.spread())}
      {down(reduced.height + reduced.spread, PARTS.spread())}
      {down(reduced.height, PARTS.height())}
      {rowsOf(reduced, frame.rows)}
    </svg>
  )
}
