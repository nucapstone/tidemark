// @vitest-environment happy-dom
import { Menu }             from '@tidemark/kit/controls'
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as spreads                from '../../../../lib/shared/findings/spreads.ts'
import * as found                  from '../../../../lib/shared/findings/traces.ts'
import { PassAcross }              from '../../../../theme/components/findings/crossing.tsx'
import { GaugeTraces }             from '../../../../theme/components/findings/gauge.tsx'
import { SpreadPanels }            from '../../../../theme/components/findings/spreads.tsx'
import * as residuals              from '../../../../theme/components/residuals/parts.ts'
import { optionsIn, pick, pickedIn, stepOn } from '../../../common/harness/controls.ts'
import { pointingAt, test }        from '../../../common/harness/mounting.ts'

/**
 * How many points the spread figure draws for `product`, one for each bin of
 * each series holding a spread above zero.
 */
const counted = (product: string): number => spreads.CONDITIONS
  .flatMap(condition => spreads.binsOf(product, condition))
  .flatMap(bin => [bin.applied?.mad ?? 0, bin.leftOut?.mad ?? 0])
  .filter(mad => mad > 0).length

/**
 * Where the ring around the pass a figure reaches stands in each of its
 * charts, by the across of its middle.
 */
const ringsIn = (widget: VueWrapper): string[] =>
  widget.findAll('svg[role=slider] circle.pen-ink.stroke-2').map(ring => ring.attributes('cx')!)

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
    const near   = passes[found.middleOf(passes)]!
    expect(widget.find('[data-part=receipt] caption').text()).toContain(found.passNamed(near))
    await stepOn(widget.findAll('[role=slider]')[1]!, 'Home')
    expect(widget.find('[data-part=receipt] caption').text()).toContain(found.passNamed(passes[0]!))
    await chose(widget, 1, found.keyOf(passes.at(-1)!))
    expect(widget.find('[data-part=receipt] caption').text()).toContain(found.passNamed(passes.at(-1)!))
  })

  test('sets each step of the traced pass in centimeters, its residual alone as the result', () => {
    const widget = mount(GaugeTraces)
    const passes = found.tracesAt('NWLON_8418150')
    const steps  = found.stepsOf(passes[found.middleOf(passes)]!)
    const rows   = widget.findAll('[data-part=receipt] tr')
    expect(rows.map(row => row.findAll('td').at(-1)!.text())).toStrictEqual(steps.map(step => found.centimeters(step.value)))
    expect(rows.at(-1)!.attributes('data-part')).toBe('result')
    expect(rows.filter(row => row.attributes('data-part') === 'result')).toHaveLength(1)
  })
})

describe('reaching a pass on either chart', () => {
  test('steps from pass to pass with the arrow keys on either chart, ringing the same pass on both', async () => {
    const widget = mount(GaugeTraces)
    const passes = found.tracesAt('NWLON_8418150')
    const [levels, residuals] = widget.findAll('[role=slider]')
    await stepOn(levels!, 'Home')
    await stepOn(residuals!, 'ArrowRight')
    expect(widget.find('[data-part=receipt] caption').text()).toContain(found.passNamed(passes[1]!))
    expect(residuals!.attributes('aria-valuetext')).toBe(found.passNamed(passes[1]!))
    const rings = ringsIn(widget)
    expect(rings).toHaveLength(2)
    expect(rings[0]).toBe(rings[1])
  })

  test('reaches the pass nearest the pointer anywhere in the plot, ringed on both charts', async () => {
    const widget = mount(GaugeTraces)
    const passes = found.tracesAt('NWLON_8418150')
    const last   = widget.findAll('[data-part=residual]').at(-1)!.find('circle')
    await pointingAt(widget.findAll('[role=slider]')[1]!.element, [Number(last.attributes('cx')) + 3, Number(last.attributes('cy')) - 3])
    expect(widget.find('[data-part=receipt] caption').text()).toContain(found.passNamed(passes.at(-1)!))
    expect(new Set(ringsIn(widget))).toStrictEqual(new Set([last.attributes('cx')]))
  })

})

describe('another gauge', () => {
  test('draws the gauge a reader picks and stacks every one of its passes inside the strip’s reach', async () => {
    const widget  = mount(GaugeTraces)
    const station = found.STATIONS_TRACED.find(each => each !== 'NWLON_8418150')!
    await chose(widget, 0, station)
    const passes = found.tracesAt(station)
    const { mad, median } = found.spreadOf(found.keptOf(passes))
    const reach  = Math.max(10, 6 * mad)
    expect(widget.findAll('[data-part=level]')).toHaveLength(passes.length)
    expect(widget.findAll('[data-part=stacked]'))
      .toHaveLength(passes.filter(trace => Math.abs(trace.residual - median) <= reach).length)
  })

  test('draws each pass the screen sets aside hollow and leaves it out of the offset', async () => {
    const widget  = mount(GaugeTraces)
    const station = found.STATIONS_TRACED.find(each => found.tracesAt(each).some(trace => trace.screened))!
    await chose(widget, 0, station)
    const passes = found.tracesAt(station)
    const hollow = `circle.${residuals.PARTS.hollow().split(' ').join('.')}`
    expect(widget.findAll(`[data-part=residual] ${hollow}`)).toHaveLength(passes.filter(trace => trace.screened).length)
    expect(widget.text()).toContain(`the median of ${found.keptOf(passes).length} kept passes`)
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
    const above    = widget.findAll('[data-part=past]').find(label => label.text().startsWith('+'))!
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

  test('reads out the bin a reader steps to, ringed in its panel, with its spread across every panel', async () => {
    const widget = mount(SpreadPanels)
    const panels = widget.findAll('[data-part=panel]')
    expect(widget.findAll('[data-part=reached]')).toHaveLength(0)
    await stepOn(panels[1]!, 'ArrowRight')
    const bin = spreads.binsOf(spreads.PRODUCTS[0]!.key, 'coast')[1]!
    expect(widget.find('[data-part=readout]').text()).toContain(spreads.binNamed('coast', bin.bin))
    expect(panels[1]!.findAll('[data-part=reached]').length).toBeGreaterThan(0)
    expect(panels[0]!.findAll('[data-part=reached]')).toHaveLength(0)
    expect(widget.findAll('[data-part=guide]').length).toBeGreaterThan(1)
  })

  test('reaches the bin nearest the pointer in any panel', async () => {
    const widget = mount(SpreadPanels)
    const panel  = widget.findAll('[data-part=panel]')[0]!
    const first  = panel.findAll('[data-part=bin]')[0]!
    await pointingAt(panel.element, [Number(first.attributes('cx')), Number(first.attributes('cy'))])
    const bin = spreads.binsOf(spreads.PRODUCTS[0]!.key, 'cross_track')[0]!
    expect(widget.find('[data-part=readout]').text()).toContain(spreads.binNamed('cross_track', bin.bin))
  })

  test('draws a point for every bin of both series, and the next product’s on a pick', async () => {
    const widget = mount(SpreadPanels)
    expect(widget.findAll('[data-part=bin]')).toHaveLength(counted(spreads.PRODUCTS[0]!.key))
    await pick(optionsIn(widget)[1]!)
    expect(widget.findAll('[data-part=bin]')).toHaveLength(counted(spreads.PRODUCTS[1]!.key))
  })

  test('lets the bin reached go when a reader picks a product with fewer bins', async () => {
    const keys      = spreads.PRODUCTS.map(product => product.key)
    const fewer     = (key: string, condition: spreads.Condition): boolean =>
      spreads.binsOf(key, condition).length < spreads.binsOf(keys[0]!, condition).length
    const condition = spreads.CONDITIONS.find(each => keys.some(key => fewer(key, each)))!
    const widget    = mount(SpreadPanels)
    await stepOn(widget.findAll('[data-part=panel]')[spreads.CONDITIONS.indexOf(condition)]!, 'End')
    expect(widget.findAll('[data-part=reached]').length).toBeGreaterThan(0)
    await pick(optionsIn(widget)[keys.findIndex(key => fewer(key, condition))]!)
    expect(widget.findAll('[data-part=reached]')).toHaveLength(0)
    expect(widget.find('[data-part=readout]').text()).toMatch(/^Point at a panel/u)
  })
})

describe('the card and the line a reached mark opens', () => {
  test('reaches the pass in the pointer’s column on either chart, wherever it stands up or down, with a line down both charts and its card', async () => {
    const widget = mount(GaugeTraces, { attachTo: document.body })
    const passes = found.tracesAt('NWLON_8418150')
    expect(widget.findAll('[data-part=cursor]')).toHaveLength(0)
    const last = widget.findAll('[data-part=residual]').at(-1)!.find('circle')
    await pointingAt(widget.findAll('[role=slider]')[1]!.element, [Number(last.attributes('cx')), 40])
    expect(widget.findAll('[data-part=cursor]')).toHaveLength(2)
    const card = document.body.querySelector('[data-part=card]')!.textContent
    for (const said of [found.passNamed(passes.at(-1)!), found.centimeters(passes.at(-1)!.residual, { signed: true })]) expect(card).toContain(said)
  })

  test('cuts a long gauge name beneath its mark to its start and an ellipsis, and names it whole on the card its column opens', async () => {
    const crossing = found.CROSSINGS.find(each => each.traces.some(trace => found.namedOf(trace.station).length > 30))!
    const widget   = mount(PassAcross, { attachTo: document.body })
    await chose(widget, 0, crossing.key)
    const index = crossing.traces.findIndex(trace => found.namedOf(trace.station).length > 30)
    const whole = found.namedOf(crossing.traces[index]!.station)
    const name  = widget.findAll('[data-part=name]')[index]!
    const cut   = name.text()
    expect(cut.endsWith('…')).toBe(true)
    expect(whole.startsWith(cut.slice(0, -1))).toBe(true)
    await pointingAt(widget.find('[role=slider]').element, [Number(name.attributes('x')), 40])
    expect(widget.findAll('[data-part=cursor]')).toHaveLength(1)
    expect(document.body.querySelector('[data-part=card]')!.textContent).toContain(whole)
  })
})
