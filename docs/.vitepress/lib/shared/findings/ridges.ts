import * as svg            from '@tidemark/kit/drawing'
import { quantileSorted } from 'd3-array'

import { figure }                 from '../common/lengths.ts'
import { GAUGES, GOAL, type Gauge as Summary } from '../residuals/residuals.ts'
import { TRACES }                 from './traces.ts'

/**
 * One gauge as the ridges draw it: the statistics `tidemark compare` ships
 * for it, the residuals of the passes the screen keeps in order, the name a
 * row sets beside its ridge, and whether its bias sits far below zero.
 */
export interface Ridge extends Summary {
  readonly bias      : number
  readonly deviation : number
  readonly far       : boolean
  readonly kept      : number[]
  readonly q1        : number
  readonly q3        : number
  readonly short     : string
}

/**
 * The scale a ridge is drawn on: its reach in centimeters, the ticks it
 * labels, and the spacing of the residuals its density is sampled at.
 */
export interface Axis {
  readonly from  : number
  readonly step  : number
  readonly ticks : readonly number[]
  readonly to    : number
}

/**
 * The gauges of one group of rows, the group's key and its name, and the
 * scale they share.
 */
export interface Group {
  readonly axis   : Axis
  readonly gauges : readonly Ridge[]
  readonly key    : 'anchors' | 'far' | 'targets'
  readonly label  : string
}

/**
 * The bias in centimeters past which a target leaves the cluster every other
 * gauge shares and takes a scale of its own.
 */
export const FAR = -30

/**
 * The scale the anchors and the targets near zero share, and the scale of the
 * targets far below it, in centimeters.
 */
export const AXES = {
  deep : { from: -440, step: 4, ticks: [-400, -300, -200, -100], to: -10 },
  main : { from: -30, step: 0.5, ticks: [-20, -10, 0, 10, 20, 30], to: 40 }
} as const satisfies Record<string, Axis>

/**
 * The share of its peak a density falls to before its mountain counts as
 * ended.
 */
const ENDED = 0.02

/**
 * The shorter names a row sets where the label the site gives a gauge runs
 * long, by station.
 */
const SHORT: Readonly<Record<string, string>> = {
  Greenstream_tide_ME_RKL                : 'Apprenticeshop',
  Hohonu_tide_Bath_ME                    : 'Bath',
  Hohonu_tide_Boothbay_Harbor_ME         : 'Boothbay Harbor',
  Hohonu_tide_Cape_Neddick_River_York_ME : 'Cape Neddick',
  Hohonu_tide_East_Boothbay_ME           : 'East Boothbay',
  Hohonu_tide_Fore_River_Portland_ME     : 'Fore River',
  Hohonu_tide_Machias_radar              : 'Machias radar',
  Hohonu_tide_Machias_ultrasonic         : 'Machias sonic',
  Hohonu_tide_Stonington_Harbor_ME       : 'Stonington',
  Hohonu_tide_ME_JON                     : 'Jonesport',
  NWLON_8411060                          : 'Cutler',
  USGS_tide_Saco_ME                      : 'Camp Ellis',
  brown_tide_ME_RLB                      : 'Lindsey Brook',
  brown_tide_ME_RPL                      : 'Rockland Landing'
}

const byBias = (a: Ridge, b: Ridge): number => a.bias - b.bias

/**
 * A gauge's density of residuals across `at`, a Gaussian kernel of bandwidth
 * `width` in centimeters over `values`.
 */
function densityOf(values: readonly number[], at: readonly number[], width: number): number[] {
  const scale = 1 / (values.length * width * Math.sqrt(2 * Math.PI))
  return at.map(x => values.reduce((sum, value) => sum + Math.exp(-0.5 * ((x - value) / width) ** 2), 0) * scale)
}

/**
 * Silverman's bandwidth for sorted `values` of spread `sd`, held to `least`
 * centimeters or more.
 */
export function bandwidthOf(values: number[], sd: number, least: number): number {
  const iqr = quantileSorted(values, 0.75)! - quantileSorted(values, 0.25)!
  return Math.max(least, 0.9 * Math.min(sd, iqr / 1.34) * values.length ** -0.2)
}

function ridgeOf(summary: Summary & { bias: number, deviation: number }): Ridge {
  const kept = TRACES.filter(trace => trace.station === summary.station && !trace.screened)
    .map(trace => trace.residual)
    .toSorted((a, b) => a - b)
  return {
    ...summary,
    far   : summary.bias < FAR,
    kept,
    q1    : quantileSorted(kept, 0.25)!,
    q3    : quantileSorted(kept, 0.75)!,
    short : SHORT[summary.station] ?? summary.label.split(',')[0]!
  }
}

/**
 * Every gauge holding a bias and a spread, the anchors first.
 */
export const RIDGES: readonly Ridge[] = GAUGES
  .filter((gauge): gauge is Summary & { bias: number, deviation: number } => gauge.bias !== null && gauge.deviation !== null)
  .map(ridgeOf)

/**
 * The three groups the gauges are set in, each ordered by its gauges' bias:
 * the anchors, the targets that share their scale, and the targets far
 * below zero.
 */
export const GROUPS: readonly Group[] = [
  { axis: AXES.main, gauges: RIDGES.filter(gauge => gauge.anchor).toSorted(byBias), key: 'anchors', label: 'Anchors' },
  { axis: AXES.main, gauges: RIDGES.filter(gauge => !gauge.anchor && !gauge.far).toSorted(byBias), key: 'targets', label: 'Targets' },
  { axis: AXES.deep, gauges: RIDGES.filter(gauge => gauge.far).toSorted(byBias), key: 'far', label: 'Targets far below zero' }
]

/**
 * A gauge's density sampled along its group's scale, with its own peak.
 */
export interface Sampled {
  readonly at      : readonly number[]
  readonly density : readonly number[]
  readonly peak    : number
}

const AXIS_OF = new Map(GROUPS.flatMap(group => group.gauges.map(gauge => [gauge.station, group.axis] as const)))

/**
 * Each gauge's density of its kept passes along its scale.
 */
export const SAMPLED: ReadonlyMap<string, Sampled> = new Map(RIDGES.map(gauge => {
  const axis    = AXIS_OF.get(gauge.station)!
  const at      = svg.range(axis.from, axis.to, axis.step)
  const density = densityOf(gauge.kept, at, bandwidthOf(gauge.kept, gauge.deviation, gauge.far ? 6 : 1.2))
  return [gauge.station, { at, density, peak: Math.max(...density) }]
}))

/**
 * Whether the scale cuts a gauge's mountain at its low end and at its high
 * end, the mountain still standing there.
 */
export const cutOf = (gauge: Ridge): readonly [low: boolean, high: boolean] => {
  const { density, peak } = SAMPLED.get(gauge.station)!
  return [density[0]! >= peak * ENDED, density.at(-1)! >= peak * ENDED]
}

/**
 * The gauges of `group` the scale cuts.
 */
export const cutIn = (group: Group): number => group.gauges.filter(gauge => cutOf(gauge).some(Boolean)).length

/**
 * The points of a gauge's ridge on `base`, `x` placing each residual and
 * `tall` the height of its peak.
 */
export const ridgePoints = (gauge: Ridge, x: (value: number) => number, base: number, tall: number): svg.Point[] => {
  const { at, density, peak } = SAMPLED.get(gauge.station)!
  return at.map((value, k) => [x(value), base - Math.min(1, density[k]! / peak) * tall] as const)
}

/**
 * The ridge `points` closed down to `base`, a shape to fill.
 */
export const areaOf = (points: readonly svg.Point[], base: number): string =>
  `M${svg.fmt(points[0]![0])} ${svg.fmt(base)} ${svg.trail(points, 'L')} L${svg.fmt(points.at(-1)![0])} ${svg.fmt(base)} Z`

/**
 * The height of the ridge `points` at `x`, read from the nearest sample.
 */
export const heightAt = (points: readonly svg.Point[], x: number): number =>
  points.reduce((best, point) => Math.abs(point[0] - x) < Math.abs(best[0] - x) ? point : best)[1]

/**
 * Where a residual stands between `left` and `right` on `axis`, held to its
 * ends.
 */
export const xOn = (axis: Axis, left: number, right: number) => (value: number): number =>
  svg.lerp(left, right, (svg.clamp(value, axis.from, axis.to) - axis.from) / (axis.to - axis.from))

/**
 * The distance `awayOf` gives a row in another group than the pointed one's.
 */
export const FARAWAY = 12

/**
 * How many rows a gauge's stands from the pointed one's, or `FARAWAY` where it
 * is in another group.
 */
export const awayOf = (gauge: Ridge, on: Ridge): number => {
  const mates = GROUPS.find(group => group.gauges.includes(on))!.gauges
  return mates.includes(gauge) ? Math.abs(mates.indexOf(gauge) - mates.indexOf(on)) : FARAWAY
}

/**
 * The three states a bias or a spread takes: within the goal, up to twice
 * it, and past that, each by the hue its bar is drawn in.
 */
export const STATES = [
  { hue: 'celadon', said: `Within ${GOAL} cm`, to: GOAL },
  { hue: 'cashmere', said: `${GOAL} to ${2 * GOAL} cm`, to: 2 * GOAL },
  { hue: 'apricot', said: `Past ${2 * GOAL} cm`, to: Infinity }
] as const

export type State = typeof STATES[number]

export const stateOf = (value: number): State => STATES[Math.abs(value) <= GOAL ? 0 : Math.abs(value) <= 2 * GOAL ? 1 : 2]

const NEAR = RIDGES.filter(gauge => !gauge.far)

/**
 * The farthest bias from zero and the widest spread among the gauges that
 * share a scale, where a figure's bar is full.
 */
export const FARTHEST = Math.max(...NEAR.map(gauge => Math.abs(gauge.bias)))
export const WIDEST   = Math.max(...NEAR.map(gauge => gauge.deviation))

/**
 * A length with its sign and no unit.
 */
export const bare = (value: number, places = 1): string => figure(value, { places, signed: true })

/**
 * A length with no sign and no unit.
 */
export const plain = (value: number, places = 1): string => figure(value, { places })

/**
 * Every statistic a gauge's row reads out, the words a screen reader takes.
 */
export const said = (gauge: Ridge): string => {
  const [mean, rmsd, correlation] = [gauge.mean_absolute, gauge.rmsd, gauge.correlation]
  const name = gauge.label.startsWith(gauge.short) ? gauge.label : `${gauge.short}, ${gauge.label}`
  return `${name}, ${gauge.anchor ? 'anchor' : 'target'}: bias ${bare(gauge.bias)} cm, `
    + `standard deviation ${plain(gauge.deviation)} cm, RMSD ${rmsd === null ? 'undefined' : `${plain(rmsd)} cm`}, `
    + `mean absolute ${mean === null ? 'undefined' : `${plain(mean)} cm`}, median ${bare(gauge.median)} cm, `
    + `MAD ${plain(gauge.mad)} cm, correlation ${correlation === null ? 'undefined' : figure(correlation, { places: 3 })}, `
    + `${gauge.passes} passes, ${gauge.screened} screened`
}
