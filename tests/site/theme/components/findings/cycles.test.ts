// @vitest-environment happy-dom
import { PAUSES }                 from '@tidemark/kit/drawing'
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import { CYCLES, LANES }         from '../../../../../docs/.vitepress/lib/shared/findings/coverage.ts'
import { CycleSlots }            from '../../../../../docs/.vitepress/theme/components/findings/cycles.tsx'
import { pastSchedule }          from '../../../common/findings/schedule.ts'
import { after, resizing, test } from '../../../common/harness/mounting.ts'

/**
 * Reads the cycle the card in the slot names.
 */
const slotted = (widget: VueWrapper): string => widget.get('[data-slot] .font-title').text()

/**
 * Finds the cell of `cycle`.
 */
const cellOf = (widget: VueWrapper, cycle: number) => widget.get(`[data-cycle="${cycle}"]`)

/**
 * The last cycle a look went missing in, which the figure opens on.
 */
const OPENED = CYCLES.findLast(one => one.missing > 0)!
/**
 * The first cycle a look went missing in.
 */
const MISSED = CYCLES.find(one => one.missing > 0)!

describe('the cycles calendar', () => {
  test('names on its strips only the gauges the coverage page’s filter draws', () => {
    const named = mount(CycleSlots).findAll('[data-slot] svg [data-station]').map(dot => dot.attributes('data-station')!)
    expect([named.length > 0, named.filter(one => !LANES.some(lane => lane.place.station === one))])
      .toStrictEqual([true, []])
  })

  test('draws a cell for every cycle, hatching each one a look went missing in, and a row for each in its table', () => {
    const widget = mount(CycleSlots)
    expect([
      widget.findAll('[data-cycle]').length,
      widget.findAll('[data-cycle] rect[fill^="url("]').length,
      widget.findAll('details tbody tr').length
    ]).toStrictEqual([CYCLES.length, CYCLES.filter(one => one.missing > 0).length, CYCLES.length])
  })

  test('follows the cell a pointer rests on, and holds the one pressed once the pointer leaves', async () => {
    const widget = mount(CycleSlots)
    await cellOf(widget, 1).trigger('pointerenter')
    const pointed = slotted(widget)
    await cellOf(widget, 1).trigger('pointerleave')
    await after(PAUSES.reach)
    const left = slotted(widget)
    await cellOf(widget, 2).trigger('click')
    await after(PAUSES.reach)
    expect([pointed, left, slotted(widget)]).toStrictEqual(['Cycle 1', `Cycle ${OPENED.cycle}`, 'Cycle 2'])
  })

  test('marks the cell pressed and reads each cell out with its pairs', async () => {
    const widget = mount(CycleSlots)
    await cellOf(widget, 3).trigger('click')
    expect([cellOf(widget, 3).attributes('aria-pressed'), cellOf(widget, 3).attributes('aria-label')!.startsWith(`Cycle 3, from`)])
      .toStrictEqual(['true', true])
  })

})

describe('the card in the cycles’ slot', () => {
  test('counts the cycle pressed: its pairs, its gauges, and its looks missing of those due', async () => {
    const widget = mount(CycleSlots)
    const one    = MISSED
    await cellOf(widget, one.cycle).trigger('click')
    const counts = widget.findAll('[data-slot] .grid-cols-3 > div').map(count => count.text())
    expect(counts).toStrictEqual([
      `${one.paired}Paired, ${one.kept} kept`, `${one.stations}Gauges`, `${one.missing}Missing of ${one.due}`
    ])
  })

  test('sets a cycle past the schedule apart, its looks uncounted', async () => {
    const [{ CycleSlots: cut }, { SCHEDULED }] = await pastSchedule(async () => [
      await import('../../../../../docs/.vitepress/theme/components/findings/cycles.tsx'),
      await import('../../../../../docs/.vitepress/lib/shared/findings/coverage.ts')
    ] as const)
    const widget = mount(cut)
    await cellOf(widget, SCHEDULED + 1).trigger('click')
    expect(widget.findAll('[data-slot] .grid-cols-3 > div').at(-1)!.text()).toBe('—Past the schedule')
  })

  test('names the gauge a pointer rests on in the strip, west to east', async () => {
    const widget = mount(CycleSlots)
    const strip  = widget.findAll('[data-slot] svg [data-station]')
    await strip[0]!.trigger('pointerenter')
    const first = OPENED.gauges[0]!
    expect([strip.length, widget.get('[data-named]').text().startsWith(first.name)])
      .toStrictEqual([OPENED.gauges.length, true])
  })

  test('names no gauge once the pointer leaves the strip', async () => {
    const widget = mount(CycleSlots)
    await widget.findAll('[data-slot] svg [data-station]')[0]!.trigger('pointerenter')
    await widget.get('[data-slot] svg[role=group]').trigger('pointerleave')
    expect(widget.get('[data-named]').text()).toBe('Gauges, west to east')
  })
})

describe('the cycles calendar in a narrow column', () => {
  test('turns each year into a column, its name over the top', async () => {
    const resize = resizing()
    const widget = mount(CycleSlots)
    await resize(390)
    const years  = widget.findAll('[data-visual=cycles] svg[role=group] > text').filter(text => /^\d{4}$/v.test(text.text()))
    expect(years.map(text => text.attributes('y'))).toStrictEqual(years.map(() => '12'))
  })
})
