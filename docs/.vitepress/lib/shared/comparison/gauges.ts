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
 * Twice the survey's goal, in centimeters, past which a median reads as far
 * off.
 */
const FAR = GOAL * 2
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
 * The step `value`, in centimeters, falls in by how far it departs from zero.
 */
export const stepOf = (value: number): Step => Math.abs(value) <= GOAL ? 'within' : Math.abs(value) <= FAR ? 'near' : 'far'

/**
 * The gauge named `station`.
 */
export const gaugeOf = (station: string): Gauge | undefined => GAUGES.find(one => one.station === station)
