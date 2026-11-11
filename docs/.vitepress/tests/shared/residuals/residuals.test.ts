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
  sensor    : null,
  station   : `station-${median}`,
  tier      : 'high',
  uncertain : false,
  ...fields
})

/**
 * The wide layout at a column 600 pixels wide.
 */
const WIDE = { ...residuals.TUNINGS.wide, width: 600 }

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
    expect(residuals.scaleOf(axis, WIDE, [gauge(-30, 2), gauge(5, 1)]).reach).toBe(reach)
  })

  it('places zero at the plot\'s middle and names the side a median falls past', () => {
    const { left, right, width } = WIDE
    const scale = residuals.scaleOf('25', WIDE, [])
    expect(scale.x(0)).toBe(left + (width - left - right) / 2)
    expect(scale.x(-80)).toBe(left)
    expect([scale.past(-26), scale.past(3), scale.past(40)]).toStrictEqual([-1, 0, 1])
  })

  it.each([
    [25, [-25, 0, 25]],
    [100, [-100, -50, 0, 50, 100]],
    [300, [-250, 0, 250]],
    [1800, [-1000, 0, 1000]]
  ])('ticks an axis reaching %i centimeters on the smallest step setting at most two either side', (reach, ticks) => {
    expect(residuals.ticksOf(reach)).toStrictEqual(ticks)
  })

  it.each([
    [gauge(20, 1, { offset: 10, uncertain: true }), [1]],
    [gauge(30, 1, { offset: 60, uncertain: true }), [-1]],
    [gauge(0, 1, { offset: 30, uncertain: true }), [-1, 1]],
    [gauge(0, 1, { offset: 30 }), []]
  ])('marks each side an uncertain anchor\'s offset reaches past that its median does not', (one, sides) => {
    expect(residuals.cutsOf(one, residuals.scaleOf('25', WIDE, []))).toStrictEqual(sides)
  })
})

describe('the residuals figure\'s words', () => {
  it.each([
    ['wide', {}, 22],
    ['wide', { tier: 'lower' }, 37],
    ['narrow', {}, 42],
    ['narrow', { tier: 'lower' }, 57]
  ] as const)('sets a %s row\'s height, taller where the words beside it stack', (layout, fields, tall) => {
    expect(residuals.tallOf(gauge(0, 0, fields), residuals.TUNINGS[layout])).toBe(tall)
  })

  it('names a gauge by its place, beside its sensor where another gauge shares the place', () => {
    const gauges = [
      gauge(1, 1, { name: 'Machias, ME', sensor: 'radar' }),
      gauge(2, 1, { name: 'Machias, ME', sensor: 'ultrasonic' }),
      gauge(3, 1, { name: 'Lindsey Brook, Rockland, Maine', sensor: 'radar' })
    ]
    expect(gauges.map(one => residuals.namedOf(one, gauges)))
      .toStrictEqual(['Machias, radar', 'Machias, ultrasonic', 'Lindsey Brook, Rockland'])
  })

  it.each([
    ['Lindsey Brook, Rockland, Maine', ['Lindsey Brook', 'Rockland']],
    ['Department of Marine Resources, Boothbay Harbor, ME', ['Department of Marine', 'Resources, Boothbay', 'Harbor']],
    ['Chebeague Island, ME', ['Chebeague Island']]
  ])('wraps the name %s onto the lines of the wide layout', (name, lines) => {
    expect(residuals.linesOf(gauge(0, 0, { name }), [])).toStrictEqual(lines)
  })

  it.each([
    [gauge(0, 0), ''],
    [gauge(0, 0, { tier: 'lower' }), 'lower quality'],
    [gauge(0, 0, { tier: 'pending' }), 'pending'],
    [gauge(0, 0, { uncertain: true }), 'uncertain']
  ])('names the words beside a gauge', (one, words) => {
    expect(residuals.besideOf(one)).toBe(words)
  })
})
