import * as svg from '@tidemark/kit/drawing'

import shipped from '../../rendered/residuals.json' with { type: 'json' }

/**
 * The reach a reader picks for the residual axis, in centimeters either side
 * of zero, or `all` to reach the median farthest from zero.
 */
export type Axis = (typeof AXES)[number]

/**
 * One gauge's summary of its residuals as `tidemark compare` ships it, the
 * median and the median absolute deviation in centimeters, the passes behind
 * them, and the uncertainty of its NAVD 88 offset in centimeters, empty where
 * the catalog measures no offset for the gauge.
 */
export interface Gauge {
  readonly anchor    : boolean
  readonly mad       : number
  readonly median    : number
  readonly name      : string
  readonly offset    : number | null
  readonly passes    : number
  readonly station   : string
  readonly tier      : string
  readonly uncertain : boolean
}

/**
 * The gauges of one section of the figure under the heading it carries.
 */
export interface Section {
  readonly gauges : readonly Gauge[]
  readonly label  : string
}

/**
 * Where a residual stands across the plate, `x` placing a value in
 * centimeters and `past` naming the side of the axis a value falls beyond, or
 * zero where it falls inside it, on an axis reaching `reach` either side.
 */
export interface Scale {
  readonly past  : (centimeters: number) => -1 | 0 | 1
  readonly reach : number
  readonly x     : (centimeters: number) => number
}

/**
 * The numbers that lay the figure out, a plate `width` pixels wide with the
 * gauge names `inset` pixels in from its edge within the `left` pixels and
 * the pass counts in the `right`, each `gap` pixels off the plot, each row
 * `row` pixels tall beneath the `top` pixels the goal's label takes, and the
 * steps a tick on the residual axis may fall on, in centimeters. A median is
 * a point of radius `point`, an uncertain anchor's offset a bracket `bracket`
 * pixels tall, and a median past the axis an arrow `arrow.long` pixels long
 * reaching `arrow.half` either side of its row's middle.
 */
export interface Tuning {
  readonly arrow   : { half: number, long: number }
  readonly bracket : number
  readonly gap     : number
  readonly inset   : number
  readonly left    : number
  readonly point   : number
  readonly right   : number
  readonly row     : number
  readonly steps   : readonly number[]
  readonly top     : number
  readonly width   : number
}

/**
 * The words the figure sets beside a gauge for each tier the lab rates it in
 * other than high, as `Tier` in `tidemark.sources.gauges.ratings` names each.
 */
const BESIDE: Readonly<Record<string, string>> = { lower: 'lower quality', pending: 'pending' }

export const AXES = ['25', '100', '300', 'all'] as const
/**
 * The reach the figure opens on, ±1 m.
 */
export const OPENS: Axis = '100'
/**
 * The ±5 cm a field survey's protocol is designed to hold a sensor's
 * elevation within, the goal each gauge's median residual is drawn against.
 */
export const GOAL = 5
/**
 * Each gauge `tidemark compare` summarized.
 */
export const GAUGES = shipped.gauges as readonly Gauge[]
export const TUNING: Tuning = {
  bracket : 14,
  gap     : 10,
  inset   : 8,
  left    : 380,
  point   : 5,
  right   : 70,
  row     : 22,
  steps   : [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 25_000],
  top     : 34,
  width   : 1000,

  arrow: { half: 5, long: 8 }
}

/**
 * The words the figure sets beside a gauge, the tier the lab rates it in where
 * that tier is other than high, and `uncertain` on an uncertain anchor.
 */
export const besideOf = (gauge: Gauge): string =>
  [BESIDE[gauge.tier], gauge.uncertain ? 'uncertain' : '']
    .filter(Boolean).join(', ')

/**
 * A residual in centimeters as the axis reads it, in meters from 1 m.
 */
export const spoken = (centimeters: number): string =>
  Math.abs(centimeters) >= 100
    ? `${(centimeters / 100).toFixed(Math.abs(centimeters) >= 1000 ? 0 : 1)} m`
    : `${centimeters.toFixed(0)} cm`

/**
 * The anchors apart from the targets, each section ordered by its median.
 */
export const sectionsOf = (gauges: readonly Gauge[] = GAUGES): Section[] =>
  ([['Anchors', true], ['Targets', false]] as const).map(([label, anchor]) => ({
    gauges : gauges.filter(gauge => gauge.anchor === anchor).toSorted((a, b) => a.median - b.median),
    label
  }))

/**
 * The scale the residual axis takes at `axis`, reaching the median farthest
 * from zero at `all`.
 */
export function scaleOf(axis: Axis, gauges: readonly Gauge[] = GAUGES, tuning: Tuning = TUNING): Scale {
  const reach = axis === 'all' ? Math.max(...gauges.map(gauge => Math.abs(gauge.median) + gauge.mad)) : Number(axis)
  return {
    past  : centimeters => Math.abs(centimeters) > reach ? (Math.sign(centimeters) as -1 | 1) : 0,
    reach,
    x     : centimeters =>
      svg.lerp(tuning.left, tuning.width - tuning.right, (svg.clamp(centimeters, -reach, reach) + reach) / (2 * reach))
  }
}

/**
 * The ticks on an axis reaching `reach` centimeters either side of zero, on the
 * smallest step that sets at most four either side.
 */
export function ticksOf(reach: number, tuning: Tuning = TUNING): number[] {
  const step = tuning.steps.find(each => reach / each <= 4) ?? tuning.steps.at(-1)!
  const most = Math.floor(reach / step) * step
  return svg.range(-most, most, step)
}
