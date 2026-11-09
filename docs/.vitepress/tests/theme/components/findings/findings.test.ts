// @vitest-environment happy-dom
import { Menu }             from '@tidemark/kit/controls'
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as spreads                from '../../../../lib/shared/findings/spreads.ts'
import * as found                  from '../../../../lib/shared/findings/traces.ts'
import { PassAcross }              from '../../../../theme/components/findings/crossing.tsx'
import { GaugeTraces }             from '../../../../theme/components/findings/gauge.tsx'
import { SpreadPanels }            from '../../../../theme/components/findings/spreads.tsx'
import { optionsIn, pick, pickedIn } from '../../../common/harness/controls.ts'
import { test }                    from '../../../common/harness/mounting.ts'

/**
 * The pass at `passes` whose residual sits nearest their median.
 */
function nearestOf(passes: readonly found.Trace[]): found.Trace {
  const middle = found.median(passes.map(trace => trace.residual))
  return passes.toSorted((a, b) => Math.abs(a.residual - middle) - Math.abs(b.residual - middle))[0]!
}

/**
 * How many points the spread figure draws for `product`, one for each bin of
 * each series holding a spread above zero.
 */
const counted = (product: string): number => spreads.CONDITIONS
  .flatMap(condition => spreads.binsOf(product, condition))
  .flatMap(bin => [bin.applied?.mad ?? 0, bin.leftOut?.mad ?? 0])
  .filter(mad => mad > 0).length

/**
 * Picks `key` on the menu at `index` of `widget`, as a reader choosing a row.
 */
async function chose(widget: VueWrapper, index: number, key: string): Promise<void> {
  widget.findAllComponents(Menu)[index]!.vm.$emit('update:picked', key)
  await widget.vm.$nextTick()
}

describe('one gauge pass by pass', () => {
  test('opens on Portland, one level and one residual for each of its passes', () => {
    const widget = mount(GaugeTraces)
    const passes = found.tracesAt('NWLON_8418150')
    expect(widget.findAll('[data-part=level]')).toHaveLength(passes.length)
    expect(widget.findAll('[data-part=residual]')).toHaveLength(passes.length)
    expect(widget.find('[data-part=correlation]').text()).toMatch(/^r = 0\.\d{3}$/u)
  })

  test('traces the pass nearest the offset until a reader picks another, then that one', async () => {
    const widget = mount(GaugeTraces)
    const passes = found.tracesAt('NWLON_8418150')
    const near   = nearestOf(passes)
    expect(widget.find('[data-part=receipt] caption').text()).toContain(found.passNamed(near))
    await widget.findAll('[data-part=residual]')[0]!.trigger('click')
    expect(widget.find('[data-part=receipt] caption').text()).toContain(found.passNamed(passes[0]!))
    await chose(widget, 1, found.keyOf(passes.at(-1)!))
    expect(widget.find('[data-part=receipt] caption').text()).toContain(found.passNamed(passes.at(-1)!))
  })

  test('draws the gauge a reader picks and stacks every one of its passes inside the strip’s reach', async () => {
    const widget  = mount(GaugeTraces)
    const station = found.STATIONS_TRACED.find(each => each !== 'NWLON_8418150')!
    await chose(widget, 0, station)
    const passes = found.tracesAt(station)
    const { mad, median } = found.spreadOf(passes.map(trace => trace.residual))
    const reach  = Math.max(10, 6 * mad)
    expect(widget.findAll('[data-part=level]')).toHaveLength(passes.length)
    expect(widget.findAll('[data-part=stacked]'))
      .toHaveLength(passes.filter(trace => Math.abs(trace.residual - median) <= reach).length)
  })

  test('folds every pass’s numbers shut as a table', () => {
    const widget = mount(GaugeTraces)
    expect(widget.findAll('details tbody tr')).toHaveLength(found.tracesAt('NWLON_8418150').length)
  })
})

describe('one pass across the gauges', () => {
  test('opens on the pass crossing the most gauges, one mark for each', () => {
    const widget = mount(PassAcross)
    expect(widget.findAll('[data-part=gauge]')).toHaveLength(found.OPENS.traces.length)
  })

  test('draws a gauge more than the limit off hollow at the edge with its value', async () => {
    const crossing = found.CROSSINGS.find(each => each.traces.some(trace => Math.abs(trace.residual) > found.LIMIT))!
    const widget   = mount(PassAcross)
    await chose(widget, 0, crossing.key)
    expect(widget.findAll('[data-part=past]'))
      .toHaveLength(crossing.traces.filter(trace => Math.abs(trace.residual) > found.LIMIT).length)
    expect(widget.findAll('details tbody tr')).toHaveLength(crossing.traces.length)
  })

  test('sets the value of a gauge past the limit above the plot, or below it, by its sign', async () => {
    const crossing = found.CROSSINGS.find(each => each.traces.some(trace => trace.residual > found.LIMIT))!
    const widget   = mount(PassAcross)
    await chose(widget, 0, crossing.key)
    const above    = widget.findAll('[data-part=past]').find(label => !label.text().startsWith('-'))!
    expect(Number(above.attributes('y'))).toBeLessThan(34)
  })
})

describe('the spread by condition', () => {
  test('opens on Level 3, one panel for each condition, each with its pooled lines', () => {
    const widget = mount(SpreadPanels)
    expect(pickedIn(widget).text()).toBe('Level 3 Unsmoothed')
    expect(widget.findAll('[data-part=panel]')).toHaveLength(spreads.CONDITIONS.length)
    expect(widget.findAll('[data-part=pooled]')).toHaveLength(2 * spreads.CONDITIONS.length)
  })

  test('draws a point for every bin of both series, and the next product’s on a pick', async () => {
    const widget = mount(SpreadPanels)
    expect(widget.findAll('[data-part=bin]')).toHaveLength(counted(spreads.PRODUCTS[0]!.key))
    await pick(optionsIn(widget)[1]!)
    expect(widget.findAll('[data-part=bin]')).toHaveLength(counted(spreads.PRODUCTS[1]!.key))
  })
})
