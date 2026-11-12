import { type Trace, tracesAt } from '../findings/traces.ts'
import { STATIONS, type Station }       from '../gauges/map/stations.ts'
import { GAUGES as SUMMARIES, GOAL, type Gauge as Summary } from '../residuals/residuals.ts'

export { GOAL }

/**
 * How far a median departs from zero, inside the survey's goal, out to twice
 * it, or past that.
 */
export type Step = 'far' | 'near' | 'within'

/**
 * One gauge the comparison pairs, its summary as `tidemark compare` ships it
 * beside every pass traced at it, oldest first, and the station it stands at.
 */
export interface Gauge extends Summary {
  readonly traces : readonly Trace[]
  readonly where  : Station
}

/**
 * A run of neighbors ordered by median sharing a step, its first place, how
 * many gauges it holds, its step, and whether its first median falls below
 * zero.
 */
export interface Run {
  readonly from     : number
  readonly n        : number
  readonly negative : boolean
  readonly step     : Step
}

/**
 * Twice the survey's goal, in centimeters, past which a median reads as far
 * off.
 */
export const FAR = GOAL * 2
/**
 * How far either side of zero, in centimeters, the comparison draws a median
 * to scale, past which it draws the median at the edge, broken at its end.
 */
export const REACH = 20
/**
 * Every gauge the residuals summarize, from west to east along the coast.
 */
export const GAUGES: readonly Gauge[] = SUMMARIES
  .map(summary => Object.assign({ traces: tracesAt(summary.station), where: STATIONS.find(one => one.station === summary.station)! }, summary))
  .toSorted((a, b) => a.where.longitude - b.where.longitude)
/**
 * Every gauge from the lowest median to the highest.
 */
export const LOW_TO_HIGH: readonly Gauge[] = GAUGES.toSorted((a, b) => a.median - b.median)
/**
 * The most passes traced at any gauge, the pool every drawing of the passes
 * keeps so its marks glide from one gauge to the next.
 */
export const MOST = Math.max(...GAUGES.map(one => one.traces.length))

/**
 * The step `value`, in centimeters, falls in by how far it departs from zero.
 */
export const stepOf = (value: number): Step => Math.abs(value) <= GOAL ? 'within' : Math.abs(value) <= FAR ? 'near' : 'far'

/**
 * The runs of neighbors in `gauges`, ordered by median, sharing a step.
 */
export const runsOf = (gauges: readonly Pick<Gauge, 'median'>[]): Run[] => gauges.reduce<Run[]>((runs, one, at) => {
  const step = stepOf(one.median)
  const last = runs.at(-1)
  if (last?.step === step) runs[runs.length - 1] = { ...last, n: last.n + 1 }
  else runs.push({ from: at, n: 1, negative: one.median < 0, step })
  return runs
}, [])

/**
 * The runs of neighbors in `LOW_TO_HIGH` sharing a step.
 */
export const RUNS: readonly Run[] = runsOf(LOW_TO_HIGH)

/**
 * The gauge named `station`.
 */
export const gaugeOf = (station: string): Gauge | undefined => GAUGES.find(one => one.station === station)
