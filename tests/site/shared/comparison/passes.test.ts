import { describe, expect, it } from 'vitest'

import * as passes   from '../../../../docs/.vitepress/lib/shared/comparison/passes.ts'
import { tracesAt } from '../../../../docs/.vitepress/lib/shared/findings/traces.ts'

describe('the targets the comparison draws', () => {
  it('holds six distinct targets, the surveys the lab made first, each with a pass for every step', () => {
    expect(passes.TARGET_LIST).toHaveLength(6)
    expect(new Set(passes.TARGET_LIST.map(each => each.station)).size).toBe(6)
    expect(passes.TARGET_LIST.map(each => each.lab)).toStrictEqual([true, true, true, false, false, false])
    for (const each of passes.TARGET_LIST) {
      expect(each.steps.map(step => step.n)).toStrictEqual(Array.from({ length: each.at }, (_, at) => at + 1))
      expect(each.steps.at(-1)!.estimate).toBe(each.final)
    }
    expect(passes.MOST).toBe(Math.max(...passes.TARGET_LIST.map(each => each.at)))
    expect(passes.OPENS_ON.at).toBe(passes.MOST)
  })

  it('bounds the interval from the sixth pass, as far from the median as its ends', () => {
    for (const each of passes.TARGET_LIST) {
      const few  = each.steps.slice(0, passes.FIRST - 1)
      const many = each.steps.slice(passes.FIRST - 1)
      expect(few.map(step => step.bounded)).toStrictEqual(few.map(() => false))
      expect(many.map(step => step.bounded)).toStrictEqual(many.map(() => true))
      expect(few.map(passes.halfOf)).toStrictEqual(few.map(() => Infinity))
      expect(many.map(passes.halfOf)).toStrictEqual(many.map(step => (step.high - step.low) / 2))
      expect(many.map(step => [step.low <= step.estimate, step.estimate <= step.high]))
        .toStrictEqual(many.map(() => [true, true]))
    }
  })

  it('shuffles the same passes into sixty orders each time, ending on the same median', () => {
    for (const each of passes.TARGET_LIST) {
      expect(each.orders).toHaveLength(passes.ORDERINGS)
      expect(each.shuffled).toHaveLength(passes.ORDERINGS)
      const sorted = each.orders.map(order => order.toSorted((a, b) => a - b))
      expect(new Set(sorted.map(order => order.join())).size).toBe(1)
      expect(each.shuffled.map(medians => medians.at(-1))).toStrictEqual(each.shuffled.map(() => each.final))
    }
  })

  it.each([
    [passes.TARGET_LIST[0]!.station, passes.TARGET_LIST[0]],
    ['nowhere', undefined]
  ])('finds %s as %o', (station, found) => {
    expect(passes.targetAt(station)).toBe(found)
  })
})

/**
 * The passes `each` needs at each goal that settles, from the narrowest goal.
 */
const needs = (each: passes.Target): number[] => passes.GOALS.map(goal => each.needed(goal)).filter(needed => needed !== null)

describe('the passes a goal needs', () => {
  it('never needs fewer passes than the first the interval bounds, nor more than the target holds', () => {
    const all = passes.TARGET_LIST.flatMap(needs)
    expect([Math.min(...all) >= passes.FIRST, Math.max(...all) <= passes.MOST]).toStrictEqual([true, true])
  })

  it('asks no more passes of a wider goal', () => {
    for (const each of passes.TARGET_LIST) expect(needs(each)).toStrictEqual(needs(each).toSorted((a, b) => b - a))
  })

  it('counts one settling pass for each ordering, and keeps the count it already made', () => {
    const [target] = passes.TARGET_LIST
    const settles  = target!.settles(passes.GOAL)
    expect(settles).toHaveLength(passes.ORDERINGS)
    expect(target!.settles(passes.GOAL)).toBe(settles)
    expect(Math.min(...settles.filter(at => at !== null))).toBeGreaterThanOrEqual(passes.FIRST)
  })

  it('holds from a pass no earlier than the first the interval bounds', () => {
    const held = passes.TARGET_LIST.map(each => each.held(passes.GOAL)).filter(at => at !== null)
    expect(Math.min(...held)).toBeGreaterThanOrEqual(passes.FIRST)
  })
})

/**
 * The first count from which every later flag holds, found from the last
 * failing flag backward.
 */
const from = (flags: boolean[]): number | null => {
  const last = flags.lastIndexOf(false)
  return last === flags.length - 1 ? null : last + 2
}

/**
 * The half-width of the interval of the first `n` of `values`, taken from the
 * order statistics alone.
 */
const halfAt = (values: readonly number[], n: number): number => {
  if (n < passes.FIRST) return Infinity
  const sorted = values.slice(0, n).toSorted((a, b) => a - b)
  const rank   = passes.rankOf(n)
  return (sorted[n - rank]! - sorted[rank - 1]!) / 2
}

describe('the rank each end of the interval stands at', () => {
  it.each([[6, 1], [8, 1], [9, 2], [11, 2], [17, 5]])('stands at %i values on the order statistic %i', (n, rank) => {
    expect(passes.rankOf(n)).toBe(rank)
  })
})

/**
 * The median of `values`, the mean of the middle two where they hold an even count.
 */
const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b)
  return (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.ceil((sorted.length - 1) / 2)]!) / 2
}

/**
 * The residuals `each` keeps, in the order SWOT made the passes.
 */
const residuals = (each: passes.Target): number[] => tracesAt(each.station)
  .filter(trace => !trace.screened)
  .toSorted((a, b) => a.time.localeCompare(b.time))
  .map(trace => trace.residual)

/**
 * Whether, at each count of passes, at least nine in ten of `each`'s orderings
 * keep their median within `goal` of the final median, from the sixth pass.
 */
const keeps = (each: passes.Target, goal: number): boolean[] => each.steps.map((step, at) =>
  step.n >= passes.FIRST && each.orders.filter(order => Math.abs(median(order.slice(0, at + 1)) - each.final) <= goal).length / passes.ORDERINGS >= 0.9)

describe('the counts each goal gives, from a computation of their own', () => {
  it('keeps the screened passes out and the rest in the order SWOT made them', () => {
    for (const each of passes.TARGET_LIST) {
      const values = residuals(each)
      expect(each.at).toBe(values.length)
      const sorted = values.toSorted((a, b) => a - b)
      expect(each.final).toBeCloseTo((sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.ceil((sorted.length - 1) / 2)]!) / 2, 9)
    }
  })

  it('needs the pass from which the interval stays inside each goal', () => {
    for (const each of passes.TARGET_LIST) {
      const values = residuals(each)
      for (const goal of passes.GOALS)
        expect(each.needed(goal)).toBe(from(values.map((_, at) => halfAt(values, at + 1) <= goal)))
    }
  })

  it('settles each ordering at the pass from which its own interval stays inside each goal', () => {
    for (const each of passes.TARGET_LIST)
      for (const goal of passes.GOALS)
        expect(each.settles(goal)).toStrictEqual(each.orders.map(order => from(order.map((_, at) => halfAt(order, at + 1) <= goal))))
  })

  it('holds from the pass at which at least nine in ten orderings keep their median inside each goal', () => {
    for (const each of passes.TARGET_LIST)
      for (const goal of passes.GOALS)
        expect(each.held(goal)).toBe(from(keeps(each, goal)))
  })

  it('draws the same orderings from the same seed', () => {
    const [target] = passes.TARGET_LIST
    const again    = new passes.Target({ lab: target!.lab, names: target!.names, station: target!.station }, 179)
    expect(again.orders).toStrictEqual(target!.orders)
  })
})
