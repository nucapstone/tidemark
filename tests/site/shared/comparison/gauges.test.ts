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
})

describe('the gauges the comparison draws', () => {
  it('holds every gauge the residuals summarize, west to east, each with the passes traced at it', () => {
    expect(compared.GAUGES.map(one => one.station).toSorted()).toStrictEqual(residuals.GAUGES.map(one => one.station).toSorted())
    const west = compared.GAUGES.map(one => one.where.longitude)
    expect(west).toStrictEqual(west.toSorted((a, b) => a - b))
    expect(compared.GAUGES.map(one => one.traces)).toStrictEqual(compared.GAUGES.map(one => tracesAt(one.station)))
  })

  it.each([
    [OPENS_AT, OPENS_AT],
    ['nowhere', undefined]
  ])('finds %s as %s', (station, found) => {
    expect(compared.gaugeOf(station)?.station).toBe(found)
  })
})
