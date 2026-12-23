import * as svg from '@tidemark/kit/drawing'
import { bisectLeft, cumsum, pairs } from 'd3-array'

import * as palette from '../../../../lib/shared/identity/palette.ts'
import { WIDGETS } from '../../../../lib/shared/identity/schemas.ts'

export type Plot = Spec['chart']

export type Spec = typeof WIDGETS.series

/**
 * One series' example line on a chart, as the points it runs through beside
 * how far along the line each point stands, and the path it draws.
 *
 * Args:
 *   points: The points the line runs through, in the order it draws them.
 */
class Line {
  readonly lengths: readonly number[]
  readonly path: string
  readonly points: readonly svg.Point[]

  constructor(points: readonly svg.Point[]) {
    this.lengths = [0, ...cumsum(pairs(points), ([from, to]) => svg.distance(from, to))]
    this.path = svg.trail(points)
    this.points = points
  }

  /**
   * Places the pen where it stands once it has drawn `share` of the line,
   * measured along the line's length.
   */
  tipAt(share: number): svg.Point {
    const { lengths, points } = this
    const reach = share * lengths.at(-1)!
    const after = svg.clamp(bisectLeft(lengths, reach), 1, points.length - 1)
    const [x0, y0] = points[after - 1]!
    const [x1, y1] = points[after]!
    const part = (reach - lengths[after - 1]!) / (lengths[after]! - lengths[after - 1]!)
    return [svg.lerp(x0, x1, part), svg.lerp(y0, y1, part)]
  }
}

/**
 * Each series' example line, as its height at each hour, in the series order.
 */
const TRACES = palette.SERIES.map((_, place) => traced(place))
/**
 * Each series' line on the full chart.
 */
export const LINES = TRACES.map(trace => new Line(plotted(WIDGETS.series.chart, trace)))
/**
 * Each series' line on the small charts, as the path it draws.
 */
export const TILES = TRACES.map(trace => svg.trail(plotted(WIDGETS.series.tile, trace)))

/**
 * An example line's heights as the points they stand at on `plot`.
 */
function plotted(plot: Plot, trace: readonly svg.Point[]): svg.Point[] {
  return trace.map(([hour, meters]) => placed(hour, meters, plot))
}

/**
 * The example line of the series at `place` in the order, as the height of
 * its lunar and its solar tide together at each hour.
 */
function traced(place: number, spec: Spec = WIDGETS.series): svg.Point[] {
  return svg.sampled(0, spec.hours, spec.step, hour =>
    [spec.lunar, spec.solar].reduce(
      (sum, tide) =>
        sum + (tide.height - place * tide.fall) * Math.sin((svg.TAU * hour) / tide.period - place * tide.lag),
      0
    )
  )
}

/**
 * Where a height `meters` above zero stands on `plot`, `hour` hours along.
 */
export function placed(hour: number, meters: number, plot: Plot, spec: Spec = WIDGETS.series): svg.Point {
  const { height, inset, width } = plot
  return [
    inset.left + (hour / spec.hours) * (width - inset.left - inset.right),
    inset.top + (1 - (meters + spec.reach) / (2 * spec.reach)) * (height - inset.top - inset.bottom)
  ]
}
