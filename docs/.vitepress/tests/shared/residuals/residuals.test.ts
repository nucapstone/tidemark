import { describe, expect, it } from 'vitest'

import * as residuals from '../../../lib/shared/residuals/residuals.ts'

/**
 * A gauge holding `median` and `mad` in centimeters, an anchor rated high
 * unless the fields given say otherwise.
 */
const gauge = (median: number, mad: number, fields: Partial<residuals.Gauge> = {}): residuals.Gauge => ({
  anchor    : true,
  mad,
  median,
  name      : 'Somewhere, ME',
  offset    : null,
  passes    : 10,
  station   : `station-${median}`,
  tier      : 'high',
  uncertain : false,
  ...fields
})

describe('the residuals figure\'s layout', () => {
  it('sets the anchors apart from the targets, each section ordered by its median', () => {
    const gauges = [gauge(4, 1), gauge(-2, 1), gauge(9, 1, { anchor: false }), gauge(-30, 2, { anchor: false })]
    expect(residuals.sectionsOf(gauges).map(({ gauges: held, label }) => [label, held.map(one => one.median)]))
      .toStrictEqual([['Anchors', [-2, 4]], ['Targets', [-30, 9]]])
  })

  it.each([
    ['25', 25],
    ['100', 100],
    ['all', 32]
  ] as const)('reaches %s centimeters at the axis %s', (axis, reach) => {
    expect(residuals.scaleOf(axis, [gauge(-30, 2), gauge(5, 1)]).reach).toBe(reach)
  })

  it('places zero at the plot\'s middle and names the side a median falls past', () => {
    const { left, right, width } = residuals.TUNING
    const scale = residuals.scaleOf('25', [])
    expect(scale.x(0)).toBe(left + (width - left - right) / 2)
    expect(scale.x(-80)).toBe(left)
    expect([scale.past(-26), scale.past(3), scale.past(40)]).toStrictEqual([-1, 0, 1])
  })

  it.each([
    [25, [-20, -10, 0, 10, 20]],
    [100, [-100, -75, -50, -25, 0, 25, 50, 75, 100]],
    [300, [-300, -200, -100, 0, 100, 200, 300]]
  ])('ticks an axis reaching %i centimeters on the smallest step setting four either side', (reach, ticks) => {
    expect(residuals.ticksOf(reach)).toStrictEqual(ticks)
  })

  it.each([
    [gauge(0, 0), ''],
    [gauge(0, 0, { tier: 'lower' }), 'lower quality'],
    [gauge(0, 0, { tier: 'pending' }), 'pending'],
    [gauge(0, 0, { uncertain: true }), 'uncertain']
  ])('names the words beside a gauge', (one, words) => {
    expect(residuals.besideOf(one)).toBe(words)
  })

  it.each([
    [4.4, '4 cm'],
    [-150, '-1.5 m'],
    [10_700, '107 m']
  ])('reads %d centimeters as %s', (centimeters, said) => {
    expect(residuals.spoken(centimeters)).toBe(said)
  })
})
