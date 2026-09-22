import { describe, expect, it } from 'vitest'

import { routed }                                                     from '../../lib/shared/analysis-runs.ts'
import { GRAPH, ROOM }                                                from '../../lib/shared/analysis-schemas.ts'
import * as analysis                                                  from '../../lib/shared/analysis.ts'
import { CROWDED, DEEP, GRAPHS, between, crossedBy, seats, spanning } from '../common/graphs.ts'

describe('where a run leaves and where it lands', () => {
  it.each(GRAPHS)('leaves the foot of its step and meets the head of the next, on %s', (_, steps) => {
    const { plan, runs } = seats(steps)
    expect(runs).toHaveLength(analysis.edges(steps).length)
    for (const run of runs) {
      const from = plan.at.get(run.from)!
      const to   = plan.at.get(run.to)!
      expect(run.points[0]![1]).toBeCloseTo(from.y + from.h, 1)
      expect(run.points.at(-1)![1]).toBeCloseTo(to.y, 1)
    }
  })

  it('gives two runs into one step ports of their own, so they never arrive on one line', () => {
    const { runs } = seats()
    const into     = runs.filter(run => run.to === 'joined').map(run => run.points.at(-1)![0])
    expect(new Set(into).size).toBe(into.length)
  })

  it.each(GRAPHS)('keeps every corner of %s inside the plate', (_, steps) => {
    const { plan, runs } = seats(steps)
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
  it.each(GRAPHS)('descends a column clear of every box it passes on %s', (_, steps) => {
    const { plan, runs } = seats(steps)
    const crossed        = spanning(plan, runs).flatMap(run =>
      crossedBy(plan, run.points[2]![0], plan.at.get(run.from)!.y, plan.at.get(run.to)!.y))
    expect(crossed).toEqual([])
  })

  it('gives each trunk a column of its own rather than laying one on the other', () => {
    const { plan, runs } = seats(DEEP)
    const trunks         = spanning(plan, runs).map(run => run.points[2]![0])
    expect(trunks.length).toBeGreaterThan(1)
    expect(new Set(trunks).size).toBe(trunks.length)
  })

  it('still finds a column where the layer below it fills the plate', () => {
    const { plan, runs } = seats(CROWDED)
    const far            = between(runs, 'top', 'last')
    expect(crossedBy(plan, far.points[2]![0], plan.at.get('top')!.y, plan.at.get('last')!.y))
      .toEqual([])
  })

  it('sends a run to whichever plate edge is nearer where no clearance frees a column', () => {
    const plan    = analysis.laid(DEEP)
    const nothing = { ...ROOM, least: plan.width }
    const trunks  = spanning(plan, routed(plan, nothing)).map(run => run.points[2]![0])
    expect(new Set(trunks)).toEqual(new Set([GRAPH.rows.edge, plan.width - GRAPH.rows.edge]))
  })

  it('takes the plate edge where none of its clearances leaves a column free', () => {
    const plan    = analysis.laid(CROWDED)
    const nothing = { ...ROOM, least: plan.width }
    const far     = between(routed(plan, nothing), 'top', 'last')
    expect([10, plan.width - 10]).toContain(far.points[2]![0])
  })
})
