/**
 * The five NOAA anchors slide 8 reads: each one's residuals, SWOT minus the
 * gauge in centimeters, with their median and spread, and where every pass
 * stands as a dot on the pooled swarm, in its anchor's strip, and in its
 * column once the axis zooms.
 */
import { median } from 'd3-array'

import * as gauges from '../../stage/gauges.ts'
import residuals from './anchors.json' with { type: 'json' }
import { EASE } from './timeline.ts'

/**
 * The hues the anchors take from west to east, each as the pair of custom
 * properties a drawn part reads its fill and its text from.
 */
const HUES = [
  '--ys:light-dark(var(--tm-toronto),var(--tm-toronto-mid));--ys-text:var(--tm-deep)',
  '--ys:var(--tm-celadon-shown);--ys-text:var(--tm-celadon-text)',
  '--ys:var(--tm-apricot-shown);--ys-text:var(--tm-apricot-text)',
  '--ys:var(--tm-ube-shown);--ys-text:var(--tm-ube-text)',
  '--ys:var(--tm-cashmere-shown);--ys-text:var(--tm-cashmere-text)'
] as const

/**
 * One anchor: its gauge, the name its mark carries, its hue's style, and its
 * residuals with their median and median absolute deviation to a tenth.
 */
export interface Anchor {
  gauge: gauges.Gauge
  hue: string
  index: number
  mad: number
  median: number
  res: readonly number[]
  short: string
}

const tenth = (value: number): number => Math.round(value * 10) / 10

/**
 * A centimeter figure to a tenth with its sign, a true minus for a negative.
 */
export const signed = (value: number): string =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}`

const SHORT: Record<string, string> = { NWLON_8411060: 'Cutler' }

/**
 * The anchors, west to east.
 */
export const ANCHORS: readonly Anchor[] = Object.entries(residuals)
  .map(([station, res]) => ({ gauge: gauges.BY_STATION.get(station)!, res, station }))
  .toSorted((a, b) => a.gauge.longitude - b.gauge.longitude)
  .map(({ gauge, res, station }, index) => {
    const mid = median(res)!
    return {
      gauge,
      hue: HUES[index]!,
      index,
      mad: tenth(median(res.map(value => Math.abs(value - mid)))!),
      median: tenth(mid),
      res,
      short: SHORT[station] ?? gauge.name
    }
  })

/**
 * The median of the anchors' medians, which is how far SWOT reads above the
 * gauges.
 */
export const OFFSET = tenth(median(ANCHORS.map(anchor => anchor.median))!)

/**
 * The chart's box, the rule at its top, and the zoom's two domains in
 * centimeters: the first holds every pass, the second the five strips.
 */
export const CHART = { bottom: 684, left: 400, right: 1500, rule: 246, top: 258 } as const
const DOMAINS = [
  [-15, 20],
  [-6, 10]
] as const
export const LANES = ANCHORS.map(anchor => 306 + anchor.index * 86)

/**
 * Where the axis stands: the zoom's progress `z`, how far the reading has
 * slid in centimeters, and the second its slide has reached.
 */
export interface View {
  moved: number
  part: number
  sh: number
  z: number
}

/**
 * Where `value` falls across the chart at zoom `z`.
 */
export function across(value: number, z: number): number {
  const e = EASE.inOut(z)
  const lo = DOMAINS[0][0] + (DOMAINS[1][0] - DOMAINS[0][0]) * e
  const hi = DOMAINS[0][1] + (DOMAINS[1][1] - DOMAINS[0][1]) * e
  return CHART.left + ((value - lo) / (hi - lo)) * (CHART.right - CHART.left)
}

/**
 * A beeswarm: each value at its place across, set at the nearest free offset
 * of radius `r` dots within `limit` of the row `cy`.
 */
export function swarm(xs: readonly number[], cy: number, limit: number, r: number): number[] {
  const placed: [number, number][] = []
  const gap = r * 2 + 0.4
  return xs.map(x => {
    let y = cy
    for (let k = 0; k < 120; k++) {
      const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (r * 2 + 0.6)
      if (Math.abs(off) > limit) {
        y = cy + Math.sign(off) * limit
        break
      }
      if (!placed.some(([px, py]) => Math.abs(px - x) < gap && Math.abs(py - (cy + off)) < gap)) {
        y = cy + off
        break
      }
    }
    placed.push([x, y])
    return y
  })
}

/**
 * One pass as the chart draws it: its residual, its anchor, whether it lies
 * within the anchor's spread, its row on the pooled swarm and in its strip,
 * and the column it stacks in once the axis zooms.
 */
export interface Dot {
  anchor: Anchor
  column: number
  focus: boolean
  pooled: number
  row: number
  stack: number
  value: number
}

export const RADIUS = 3.3
const WIDE = (value: number): number => CHART.left + ((value + 15) / 35) * (CHART.right - CHART.left)

/**
 * Every pass of the five anchors by its residual, with the rows it takes.
 */
export const DOTS: readonly Dot[] = (() => {
  const all = ANCHORS.flatMap(anchor => anchor.res.map(value => ({ anchor, value }))).toSorted(
    (a, b) => a.value - b.value
  )
  const pooled = swarm(
    all.map(dot => WIDE(dot.value)),
    478,
    172,
    RADIUS
  )
  const dots: Dot[] = all.map((dot, k) => ({
    anchor: dot.anchor,
    value: dot.value,
    column: Math.round(dot.value * 10) / 10,
    focus: Math.abs(dot.value - dot.anchor.median) <= dot.anchor.mad,
    pooled: pooled[k]!,
    row: 0,
    stack: 0
  }))
  for (const anchor of ANCHORS) {
    const own = dots.filter(dot => dot.anchor === anchor)
    const rows = swarm(
      own.map(dot => WIDE(dot.value)),
      LANES[anchor.index]!,
      24,
      RADIUS
    )
    const fill = new Map<number, number>()
    own.forEach((dot, k) => {
      const filled = fill.get(dot.column) ?? 0
      fill.set(dot.column, filled + 1)
      dot.row = rows[k]!
      dot.stack = LANES[anchor.index]! + 22.7 - filled * 6.6
    })
  }
  return dots
})()
