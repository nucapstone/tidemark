import { describe, expect, it } from 'vitest'

import type { Run }   from '../../lib/shared/analysis-runs.ts'
import * as analysis  from '../../lib/shared/analysis.ts'
import type { Point } from '../../lib/shared/svg.ts'
import * as graphs    from '../common/graphs.ts'

type Stretch = readonly [Point, Point]

const along = (list: readonly Run[], at: number): Run[] =>
  list.toSorted((one, two) => one.points.at(at)![0] - two.points.at(at)![0])

/**
 * Whether two runs cross, where a standing stretch of one lies across a stretch
 * of the other.
 */
const crossing = (one: Run, two: Run): boolean => stretches(one).some(mine =>
  stretches(two).some(theirs => upright(mine, theirs) || upright(theirs, mine)))

const inside = (value: number, one: number, two: number): boolean =>
  Math.min(one, two) < value && value < Math.max(one, two)

const stretches = (run: Run): Stretch[] =>
  run.points.slice(1).map((end, index) => [run.points[index]!, end])

const upright = ([top, foot]: Stretch, [left, right]: Stretch): boolean =>
  top[0] === foot[0] && inside(top[0], left[0], right[0]) && inside(left[1], top[1], foot[1])

describe('where a run leaves and where it lands', () => {
  it.each(graphs.GRAPHS)('leaves the foot of its step and meets the head of the next, on %s', (_, steps) => {
    const { plan, runs } = graphs.seats(steps)
    expect(runs).toHaveLength(analysis.edges(steps).length)
    for (const run of runs) {
      const from = plan.at.get(run.from)!
      const to   = plan.at.get(run.to)!
      expect(run.points[0]![1]).toBeCloseTo(from.y + from.h, 1)
      expect(run.points.at(-1)![1]).toBeCloseTo(to.y, 1)
    }
  })

  it('gives two runs into one step ports of their own, so they never arrive on one line', () => {
    const { runs } = graphs.seats()
    const into     = runs.filter(run => run.to === 'joined').map(run => run.points.at(-1)![0])
    expect(new Set(into).size).toBe(into.length)
  })

  it.each(graphs.GRAPHS)('ranks the ports at each step by the way each run turns, on %s', (_, steps) => {
    const { runs } = graphs.seats(steps)
    for (const [end, port, turn] of [['from', 0, 2], ['to', -1, -3]] as const) {
      for (const list of Map.groupBy(runs, run => run[end]).values()) {
        expect(along(list, port)).toEqual(along(list, turn))
      }
    }
  })

  it.each(graphs.GRAPHS)('keeps the runs of %s from crossing one another', (_, steps) => {
    const { runs } = graphs.seats(steps)
    const crossed  = runs.flatMap((one, index) => runs.slice(index + 1)
      .filter(two => crossing(one, two))
      .map(two => `${one.from}>${one.to} ${two.from}>${two.to}`))
    expect(crossed).toEqual([])
  })

  it.each(graphs.GRAPHS)('keeps every corner of %s inside the plate', (_, steps) => {
    const { plan, runs } = graphs.seats(steps)
    for (const run of runs) {
      for (const [x, y] of run.points) {
        expect(x).toBeGreaterThanOrEqual(0)
        expect(x).toBeLessThanOrEqual(plan.width)
        expect(y).toBeGreaterThanOrEqual(0)
        expect(y).toBeLessThanOrEqual(plan.height)
      }
    }
  })
})

describe('a run spanning more than one layer', () => {
  it.each(graphs.GRAPHS)('descends a column clear of every box it passes on %s', (_, steps) => {
    const { plan, runs } = graphs.seats(steps)
    const crossed        = graphs.spanning(plan, runs).flatMap(run =>
      graphs.crossedBy(plan, run.points[2]![0], plan.at.get(run.from)!.y, plan.at.get(run.to)!.y))
    expect(crossed).toEqual([])
  })

  it('descends the column the layout stood it on', () => {
    const { plan, runs } = graphs.seats(graphs.DEEP)
    const trunks         = graphs.spanning(plan, runs).map(run => run.points[2]![0])
    expect(trunks).toEqual([...plan.columns.values()])
  })

  it('gives each trunk a column of its own rather than laying one on the other', () => {
    const { plan, runs } = graphs.seats(graphs.DEEP)
    const trunks         = graphs.spanning(plan, runs).map(run => run.points[2]![0])
    expect(trunks.length).toBeGreaterThan(1)
    expect(new Set(trunks).size).toBe(trunks.length)
  })

  it('still finds a column where the layer below it fills the plate', () => {
    const { plan, runs } = graphs.seats(graphs.CROWDED)
    const far            = graphs.between(runs, 'top', 'last')
    expect(graphs.crossedBy(plan, far.points[2]![0], plan.at.get('top')!.y, plan.at.get('last')!.y))
      .toEqual([])
  })
})
