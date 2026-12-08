import { describe, expect, it } from 'vitest'

import * as compared          from '../../../../docs/.vitepress/lib/shared/comparison/gauges.ts'
import { OPENS_AT, tracesAt } from '../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import * as residuals         from '../../../../docs/.vitepress/lib/shared/residuals/residuals.ts'

describe('how far a median departs from zero', () => {
  it.each([
    [5, 'within'],
    [-5, 'within'],
    [5.1, 'near'],
    [-10, 'near'],
    [10.1, 'far']
  ] as const)('reads %s cm as %s', (value, step) => {
    expect(compared.stepOf(value)).toBe(step)
  })

  it.each([
    { medians: [], runs: [] },
    { medians: [-40, -12, -7, -1, 3, 6, 30], runs: [[0, 2, true, 'far'], [2, 1, true, 'near'], [3, 2, true, 'within'], [5, 1, false, 'near'], [6, 1, false, 'far']] },
    { medians: [1, 2, 4], runs: [[0, 3, false, 'within']] }
  ] as const)('runs $medians into $runs', ({ medians, runs }) => {
    expect(compared.runsOf(medians.map(median => ({ median }))).map(run => [run.from, run.n, run.negative, run.step]))
      .toStrictEqual(runs)
  })
})

describe('the gauges the comparison draws', () => {
  it('holds every gauge the residuals summarize, west to east, each with the passes traced at it', () => {
    expect(compared.GAUGES.map(one => one.station).toSorted()).toStrictEqual(residuals.GAUGES.map(one => one.station).toSorted())
    const west = compared.GAUGES.map(one => one.where.longitude)
    expect(west).toStrictEqual(west.toSorted((a, b) => a - b))
    expect(compared.GAUGES.map(one => one.traces)).toStrictEqual(compared.GAUGES.map(one => tracesAt(one.station)))
  })

  it('orders the gauges by median, runs them by step, and keeps a pool as large as the most passes', () => {
    const medians = compared.LOW_TO_HIGH.map(one => one.median)
    expect(medians).toStrictEqual(medians.toSorted((a, b) => a - b))
    expect(compared.RUNS.reduce((sum, run) => sum + run.n, 0)).toBe(compared.GAUGES.length)
    expect(compared.MOST).toBe(Math.max(...compared.GAUGES.map(one => one.traces.length)))
  })

  it.each([
    [OPENS_AT, OPENS_AT],
    ['nowhere', undefined]
  ])('finds %s as %s', (station, found) => {
    expect(compared.gaugeOf(station)?.station).toBe(found)
  })
})
