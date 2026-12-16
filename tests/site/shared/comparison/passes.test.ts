import { describe, expect, it } from 'vitest'

import * as passes from '../../../../docs/.vitepress/lib/shared/comparison/passes.ts'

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
const needs = (each: passes.Target): number[] => passes.GOALS.map(goal => passes.neededAt(each, goal)).filter(needed => needed !== null)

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
    const settles  = passes.settlesAt(target!, passes.GOAL)
    expect(settles).toHaveLength(passes.ORDERINGS)
    expect(passes.settlesAt(target!, passes.GOAL)).toBe(settles)
    expect(Math.min(...settles.filter(at => at !== null))).toBeGreaterThanOrEqual(passes.FIRST)
  })

  it('holds from a pass no earlier than the first the interval bounds', () => {
    const held = passes.TARGET_LIST.map(each => passes.heldAt(each, passes.GOAL)).filter(at => at !== null)
    expect(Math.min(...held)).toBeGreaterThanOrEqual(passes.FIRST)
  })
})
