// @vitest-environment happy-dom
import { PAUSES }           from '@tidemark/kit/drawing'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as compared             from '../../../../../docs/.vitepress/lib/shared/comparison/gauges.ts'
import { OPENS_AT, passNamed }   from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { ElevationsCompared }    from '../../../../../docs/.vitepress/theme/components/comparison/comparison.tsx'
import { cm }                    from '../../../../../docs/.vitepress/theme/components/comparison/parts.tsx'
import { after, resizing, test } from '../../../common/harness/mounting.ts'

/**
 * A gauge other than the one the figure opens on whose screen sets a pass
 * aside.
 */
const SCREENED = compared.GAUGES.find(one => one.station !== OPENS_AT && one.traces.some(trace => trace.screened))!

describe('the comparison of the two elevations', () => {
  test('draws one column for each gauge, lowest median to highest, and counts every gauge in its runs', () => {
    const widget = mount(ElevationsCompared)
    expect(widget.findAll('[data-part=column]')).toHaveLength(compared.GAUGES.length)
    expect(widget.findAll('svg[role=group]')[0]!.findAll('[data-station]').map(each => each.attributes('data-station')))
      .toStrictEqual(compared.LOW_TO_HIGH.map(one => one.station))
    expect(widget.findAll('[data-part=run]')).toHaveLength(compared.RUNS.length)
  })

  test('opens on Portland, its passes stacked and its median ridden over its column', () => {
    const widget = mount(ElevationsCompared)
    const one    = compared.gaugeOf(OPENS_AT)!
    expect(widget.text()).toContain(one.label)
    expect(widget.findAll('[data-part=pass]')).toHaveLength(one.traces.length)
  })

  test.each([
    ['column', 0],
    ['pin', 1]
  ])('picks a gauge on a press on its %s, writes it to the address, and crosses each pass the screen sets aside', async (_, chart) => {
    const widget = mount(ElevationsCompared)
    await widget.findAll('svg[role=group]')[chart]!.find(`[data-station="${SCREENED.station}"]`).trigger('click')
    expect(new URLSearchParams(location.search).get('gauge')).toBe(SCREENED.station)
    expect(widget.text()).toContain(SCREENED.label)
    expect(widget.findAll('[data-part=pass] [data-mark=screened]')).toHaveLength(SCREENED.traces.filter(trace => trace.screened).length)
  })

  test('opens on the gauge the address names', async () => {
    window.history.replaceState(null, '', `/?gauge=${SCREENED.station}`)
    const widget = mount(ElevationsCompared)
    await widget.vm.$nextTick()
    expect(widget.text()).toContain(SCREENED.label)
  })

  test('names the pass a press holds beneath the passes, and lets it go on a new gauge', async () => {
    const widget = mount(ElevationsCompared)
    const one    = compared.gaugeOf(OPENS_AT)!
    await widget.findAll('[data-part=pass]')[0]!.trigger('click')
    expect(widget.text()).toContain(passNamed(one.traces[0]!))
    expect(widget.text()).toContain(cm(one.traces[0]!.residual))
    await widget.findAll('svg[role=group]')[0]!.find(`[data-station="${SCREENED.station}"]`).trigger('click')
    expect(widget.text()).toContain('Each mark is one pass')
  })

  test('folds every gauge’s numbers shut as a table', () => {
    const widget = mount(ElevationsCompared)
    expect(widget.findAll('details tbody tr')).toHaveLength(compared.GAUGES.length)
  })
})

describe('reaching a gauge with a pointer', () => {
  test('names the gauge it rests on for the hold over the columns, moves on at once to the next, and lets go after the reach', async () => {
    const widget = mount(ElevationsCompared)
    const [first, next] = compared.LOW_TO_HIGH.filter(one => one.station !== OPENS_AT)
    const column = (one: compared.Gauge) => widget.findAll('svg[role=group]')[0]!.find(`[data-station="${one.station}"]`)
    const rider  = (): string => widget.find('.h-72').text()
    await column(first!).trigger('pointerenter')
    const early = rider().includes(first!.label)
    await after(PAUSES.hold)
    const held = rider().includes(first!.label)
    await column(first!).trigger('pointerleave')
    await column(next!).trigger('pointerenter')
    const moved = rider().includes(next!.label)
    await column(next!).trigger('pointerleave')
    await after(PAUSES.reach)
    expect([early, held, moved, rider().includes(compared.gaugeOf(OPENS_AT)!.label)]).toStrictEqual([false, true, true, true])
  })
})

describe('the reach each pin on the coast takes', () => {
  test.for([358, 688])('gives every pin on the coast in a column %i wide a reach of its own, none overlapping another', async width => {
    const resize = resizing()
    const widget = mount(ElevationsCompared)
    await resize(width)
    const pins = widget.find('svg[aria-label^="Each gauge on the coast"]').findAll('g[data-station]').map(pin => {
      const [x, y] = pin.attributes('transform')!.match(/-?[\d.]+/gu)!.map(Number)
      return { r: Number(pin.find('[data-part=hit]').attributes('r')), x: x!, y: y! }
    })
    expect(pins).toHaveLength(compared.GAUGES.length)
    expect(Math.min(...pins.map(pin => pin.r))).toBeGreaterThan(0)
    // Each center and radius rounds to a tenth, so two reaches meeting halfway may cross by a quarter pixel.
    expect(pins.flatMap((one, at) => pins.slice(at + 1)
      .filter(other => one.r + other.r > Math.hypot(one.x - other.x, one.y - other.y) + 0.25)
      .map(other => [one, other]))).toStrictEqual([])
  })
})
