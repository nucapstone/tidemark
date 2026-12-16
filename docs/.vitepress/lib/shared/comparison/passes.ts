import { bisectLeft, quantileSorted, shuffler } from 'd3-array'
import { randomLcg }                           from 'd3-random'

import { tracesAt }     from '../findings/traces.ts'
import { GAUGES, GOAL } from '../residuals/residuals.ts'

export { GOAL }

/**
 * One count of passes along a target's time order: the median of the passes
 * so far, the ends of its distribution-free 95% interval, whether the interval
 * exists, and the span the sixty orderings' medians keep at that count.
 */
export interface Step {
  readonly bounded  : boolean
  readonly estimate : number
  readonly high     : number
  readonly low      : number
  readonly n        : number
  readonly over     : readonly [low: number, high: number]
}

/**
 * One target: the passes the robust screen keeps in the order SWOT made them,
 * the median after all of them, every step of its time order, and the sixty
 * shuffles of the same passes.
 */
export interface Target {
  readonly at       : number
  readonly final    : number
  readonly lab      : boolean
  readonly label    : string
  readonly orders   : readonly (readonly number[])[]
  readonly shuffled : readonly (readonly number[])[]
  readonly station  : string
  readonly steps    : readonly Step[]
}

/**
 * The goals a reader picks, in centimeters either side of the final median.
 */
export const GOALS = [2, 3, 5, 8, 10] as const

/**
 * The fewest passes whose order statistics bound a median with 95% confidence.
 */
export const FIRST = 6

/**
 * The share of orderings whose medians a column's tick keeps within the goal.
 */
export const HELD = 0.9

/**
 * How many random orderings of a target's passes the figure draws.
 */
export const ORDERINGS = 60

/**
 * The targets in the order the figure draws them, the surveys the lab made
 * itself first, each beside whether the lab made it.
 */
const TARGETS = [
  ['Hohonu_tide_Machias_radar', true],
  ['Hohonu_tide_Machias_ultrasonic', true],
  ['Hohonu_tide_Bath_ME', true],
  ['Hohonu_tide_Stonington_Harbor_ME', false],
  ['Hohonu_tide_Jordans_Pier_ME', false],
  ['Hohonu_tide_ME_JON', false]
] as const

const SETTLES = new Map<string, readonly (number | null)[]>()

/**
 * The order statistic each end of a median's 95% interval stands at among `n`
 * values, counting from one: the largest k whose binomial tail below it holds
 * at most 2.5%, and at least the first. The ends are the kth smallest and kth
 * largest values.
 */
function rankOf(n: number): number {
  let [tail, term, k] = [0, 0.5 ** n, 0]
  while (k < n && tail + term <= 0.025) {
    tail += term
    term *= (n - k) / (k + 1)
    k += 1
  }
  return Math.max(1, k)
}

/**
 * The first count from which every later flag holds, or null where the last
 * does not.
 */
function settledFrom(flags: readonly boolean[]): number | null {
  let from: number | null = null
  flags.forEach((held, at) => { from = held ? from ?? at + 1 : null })
  return from
}

/**
 * The median and the interval's ends after each count of `values` taken in
 * the order given, the interval unbounded below `FIRST` passes.
 */
function runOf(values: readonly number[]): { bounded: boolean, estimate: number, high: number, low: number }[] {
  const sorted: number[] = []
  return values.map((value, at) => {
    sorted.splice(bisectLeft(sorted, value), 0, value)
    const n    = at + 1
    const rank = rankOf(n)
    return { bounded: n >= FIRST, estimate: quantileSorted(sorted, 0.5)!, high: sorted[n - rank]!, low: sorted[rank - 1]! }
  })
}

/**
 * The target at `station`, its sixty shuffles seeded by `seed`.
 */
function targetOf(station: string, lab: boolean, seed: number): Target {
  const values   = tracesAt(station)
    .filter(trace => !trace.screened)
    .toSorted((a, b) => a.time.localeCompare(b.time))
    .map(trace => trace.residual)
  const shuffle  = shuffler(randomLcg(seed))
  const orders   = Array.from({ length: ORDERINGS }, () => shuffle([...values]))
  const shuffled = orders.map(order => runOf(order).map(step => step.estimate))
  const steps    = runOf(values).map((step, at): Step => {
    const over = shuffled.map(each => each[at]!).toSorted((a, b) => a - b)
    return Object.assign(step, { n: at + 1, over: [quantileSorted(over, (1 - HELD) / 2)!, quantileSorted(over, (1 + HELD) / 2)!] as const })
  })
  return {
    at    : values.length,
    final : quantileSorted(values.toSorted((a, b) => a - b), 0.5)!,
    lab,
    label : GAUGES.find(gauge => gauge.station === station)!.label,
    orders,
    shuffled,
    station,
    steps
  }
}

/**
 * Every target, in the order the figure draws them.
 */
export const TARGET_LIST: readonly Target[] = TARGETS.map(([station, lab], at) => targetOf(station, lab, 179 + at))

/**
 * The most passes any target holds.
 */
export const MOST = Math.max(...TARGET_LIST.map(each => each.at))

/**
 * The target holding the most passes, which the figure opens on.
 */
export const OPENS_ON: Target = TARGET_LIST.reduce((most, each) => each.at > most.at ? each : most)

/**
 * The half-width of a step's interval in centimeters, infinite where the
 * interval does not exist yet.
 */
export const halfOf = (step: Pick<Step, 'bounded' | 'high' | 'low'>): number =>
  step.bounded ? (step.high - step.low) / 2 : Infinity

/**
 * The target at `station`.
 */
export const targetAt = (station: string): Target | undefined => TARGET_LIST.find(each => each.station === station)

/**
 * The first pass from which the half-width of the median's interval stays
 * within `goal` centimeters through the target's last pass, or null where it
 * does not.
 */
export const neededAt = (target: Target, goal: number): number | null =>
  settledFrom(target.steps.map(step => halfOf(step) <= goal))

/**
 * The first pass from which the span the orderings' medians keep stays within
 * `goal` centimeters of the final median, or null where it does not.
 */
export const heldAt = (target: Target, goal: number): number | null => settledFrom(target.steps.map(step =>
  step.n >= FIRST && step.over[0] >= target.final - goal && step.over[1] <= target.final + goal))

/**
 * The first pass from which each random ordering's own interval stays within
 * `goal` centimeters, one entry per ordering, null where it never does.
 */
export function settlesAt(target: Target, goal: number): readonly (number | null)[] {
  const key = `${target.station}:${goal}`
  if (!SETTLES.has(key)) SETTLES.set(key, target.orders.map(order => settledFrom(runOf(order).map(step => halfOf(step) <= goal))))
  return SETTLES.get(key)!
}
