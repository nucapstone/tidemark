// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as spreads                          from '../../../../../docs/.vitepress/lib/shared/findings/spreads.ts'
import { SpreadPanels }                      from '../../../../../docs/.vitepress/theme/components/findings/spreads.tsx'
import { optionsIn, pick, pickedIn, stepOn } from '../../../common/harness/controls.ts'
import { pointingAt, test }                  from '../../../common/harness/mounting.ts'

/**
 * How many points the spread figure draws for `product`, one for each bin of
 * each series holding a spread above zero.
 */
const counted = (product: string): number => spreads.CONDITIONS
  .flatMap(condition => spreads.binsOf(product, condition))
  .flatMap(bin => [bin.applied?.mad ?? 0, bin.leftOut?.mad ?? 0])
  .filter(mad => mad > 0).length

describe('the spread by condition', () => {
  test('opens on Level 3, one panel for each condition, each with its pooled lines', () => {
    const widget = mount(SpreadPanels)
    expect(pickedIn(widget).text()).toBe('Level 3 Unsmoothed')
    expect(widget.findAll('[data-part=panel]')).toHaveLength(spreads.CONDITIONS.length)
    expect(widget.findAll('[data-part=pooled]')).toHaveLength(2 * spreads.CONDITIONS.length)
  })

  test('reads out the bin a reader steps to, ringed in its panel, '
     + 'with its spread across every panel', async () => {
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

describe('the spread’s marks', () => {
  test('leaves each bin and pooled line, which stand for every gauge, with no press', () => {
    const widget = mount(SpreadPanels)
    const marks  = widget.findAll('[data-part=bin], [data-part=pooled]')
    expect(marks.length).toBeGreaterThan(0)
    const picks  = '[role=button], [data-station], [data-pass], .cursor-pointer'
    expect(marks.filter(mark => mark.element.closest(picks))).toStrictEqual([])
  })
})
