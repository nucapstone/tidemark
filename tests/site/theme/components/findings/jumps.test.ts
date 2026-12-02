// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as jumps                    from '../../../../../docs/.vitepress/lib/shared/findings/jumps.ts'
import { type Product, productOf }   from '../../../../../docs/.vitepress/lib/shared/findings/spreads.ts'
import { ChangeJumps }               from '../../../../../docs/.vitepress/theme/components/findings/jumps.tsx'
import { optionsIn, pick, pickedIn } from '../../../common/harness/controls.ts'
import { resizing, test }            from '../../../common/harness/mounting.ts'

/**
 * The jumps of `product`, with the correction applied where `corrected`.
 */
const of = (product: Product, corrected: boolean): jumps.Jump[] =>
  jumps.JUMPS.filter(jump => productOf(jump) === product.key && jump.corrected === corrected)

/**
 * The changes of `product` the first card draws a row for, each switch in
 * SWOT's processing once across every gauge and each change to a sensor at
 * each gauge it touches.
 */
const headlines = (product: Product): string[] => [...new Set(of(product, true)
  .filter(jump => jump.kind === 'sensor' ? jump.station !== null : jump.station === null)
  .map(jump => `${jump.change}${jump.station === null ? '' : `, ${jumps.namedOf(jump.station)}`}`))]

/**
 * The jumps at each gauge of `change` in `product`, with the correction
 * applied.
 */
const gaugesOf = (product: Product, change: string): jumps.Jump[] =>
  of(product, true).filter(jump => jump.change === change && jump.station !== null)

describe('the jump at each change', () => {
  test('opens on Level 3, a row for each change and a point for each jump of both series', () => {
    const widget  = mount(ChangeJumps)
    const product = jumps.PRODUCTS[0]!
    const rows    = widget.findAll('svg[role=group]')[0]!.findAll('[data-part=row]')
    expect(pickedIn(widget).text()).toBe('Level 3 Unsmoothed')
    expect(rows.map(row => row.text())).toStrictEqual(headlines(product))
  })

  test('lists the jump at each gauge of the change a press holds, and every change again on a second press', async () => {
    const widget = mount(ChangeJumps)
    const first  = widget.findAll('svg[role=group]')[0]!.findAll('[data-part=row]')[0]!
    await first.trigger('click')
    expect(first.attributes('aria-pressed')).toBe('true')
    const change = headlines(jumps.PRODUCTS[0]!)[0]!
    expect(widget.findAll('svg[role=group]')[1]!.findAll('[data-part=row]')).toHaveLength(gaugesOf(jumps.PRODUCTS[0]!, change).length)
    await first.trigger('keydown', { key: 'Enter' })
    expect(widget.text()).toContain('Press a change')
  })

  test('draws the next product’s changes on a pick and lets the press go', async () => {
    const widget = mount(ChangeJumps)
    await widget.findAll('[data-part=row]')[0]!.trigger('click')
    await pick(optionsIn(widget)[1]!)
    expect(widget.findAll('svg[role=group]')[0]!.findAll('[data-part=row]').map(row => row.text())).toStrictEqual(headlines(jumps.PRODUCTS[1]!))
    expect(widget.text()).toContain('Press a change')
  })

  test('folds every jump of the product shut as a table', () => {
    const product = jumps.PRODUCTS[0]!
    const rows    = new Set(jumps.JUMPS.filter(jump => productOf(jump) === product.key).map(jump => `${jump.change} ${jump.station}`))
    expect(mount(ChangeJumps).findAll('details tbody tr')).toHaveLength(rows.size)
  })
})

describe('a press on a change', () => {
  test('dims every other change a press leaves out, and holds the press through a key that does not press', async () => {
    const widget = mount(ChangeJumps)
    await pick(optionsIn(widget)[1]!)
    const rows   = widget.findAll('svg[role=group]')[0]!.findAll('[data-part=row]')
    await rows[0]!.trigger('click')
    await rows[0]!.trigger('keydown', { key: 'a' })
    expect(rows[0]!.attributes('aria-pressed')).toBe('true')
    expect(rows.slice(1).map(row => row.classes('opacity-40'))).toStrictEqual(rows.slice(1).map(() => true))
  })

  test('names each card shortly in a narrow column, the change a press holds at each gauge beneath', async () => {
    const resize = resizing()
    const widget = mount(ChangeJumps)
    await resize(390)
    const first  = widget.findAll('svg[role=group]')[0]!.findAll('[data-part=row]')[0]!
    await first.trigger('click')
    const change = headlines(jumps.PRODUCTS[0]!)[0]!
    expect(widget.text()).toContain('Each change')
    expect(widget.text()).toContain('Each gauge')
    expect(widget.findAll('svg[role=group]')[1]!.findAll('[data-part=row]')).toHaveLength(gaugesOf(jumps.PRODUCTS[0]!, change).length)
  })
})
