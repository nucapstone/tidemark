// @vitest-environment happy-dom
import { PAUSES }                 from '@tidemark/kit/drawing'
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import { FATED, FATES, FATE_TOTALS, type Fate, LANES } from '../../../../../docs/.vitepress/lib/shared/findings/coverage.ts'
import { LooksKept }                                   from '../../../../../docs/.vitepress/theme/components/findings/looks.tsx'
import { after, resizing, test }                       from '../../../common/harness/mounting.ts'

/**
 * Finds the press targets of `fate`'s block.
 */
const blocksOf = (widget: VueWrapper, fate: Fate) => widget.findAll(`[data-fate="${fate}"]`)

/**
 * Reads the fate the note beneath the list names, and each gauge's count in
 * the list, an empty slot read as nothing.
 */
const noted  = (widget: VueWrapper): string => widget.get('[data-note] .font-title').text()
const listed = (widget: VueWrapper): string[] => widget.findAll('svg[role=list] g[role=listitem]').map(item => item.findAll('text').at(-1)!.text())

/**
 * The counts the list holds for `fate`, the most first, its empty slots left
 * blank.
 */
const countsOf = (fate: Fate): string[] => {
  const counts = FATED.map(row => row.fates[fate]).filter(count => count > 0).toSorted((one, other) => other - one).slice(0, 8)
  return Array.from({ length: 8 }, (_, at) => counts[at]?.toLocaleString('en-US') ?? '')
}

describe('the looks due by fate', () => {
  test('names on its rows only the gauges the coverage page’s filter draws', () => {
    const named = mount(LooksKept).findAll('svg[role=list] [data-station]').map(row => row.attributes('data-station')!)
    expect([named.length > 0, named.filter(one => !LANES.some(lane => lane.place.station === one))])
      .toStrictEqual([true, []])
  })

  test('draws a block for every fate, a press target over each, and every gauge in its table', () => {
    const widget = mount(LooksKept)
    expect([
      FATES.map(fate => blocksOf(widget, fate).length),
      widget.findAll('details tbody tr').length
    ]).toStrictEqual([FATES.map(() => 1), FATES.length + FATED.length])
  })

  test.each([
    { fate: 'kept', words: 'KEPT' }, { fate: 'screened', words: 'SET ASIDE' }, { fate: 'before', words: 'BEFORE ANY MATCH' },
    { fate: 'never', words: 'NEVER COMPARED' }, { fate: 'unpaired', words: 'NO PAIR' }, { fate: 'missing', words: 'MISSING' }
  ] as const)('labels the block of the $fate looks on the drawing with its count', ({ fate, words }) => {
    const labels = mount(LooksKept).findAll('svg[role=group] text').map(text => text.text())
    expect(labels).toContain(`${FATE_TOTALS[fate].toLocaleString('en-US')} ${words}`)
  })

  test('opens on the looks before a first pair, listing each gauge with the month of its first pair', () => {
    const widget = mount(LooksKept)
    const months = widget.findAll('svg[role=list] g[role=listitem]').map(item => item.findAll('text')[1]!.text())
    expect([noted(widget), listed(widget), months.filter(Boolean).filter(month => !/^[A-Z]{3} \d{4}$|^NO PAIR$/v.test(month))])
      .toStrictEqual(['Before the gauge’s first pair', countsOf('before'), []])
  })

  test('pads every press target to at least 24 px across and down', () => {
    const sizes = mount(LooksKept).findAll('[data-fate] rect').map(rect => [Number(rect.attributes('width')), Number(rect.attributes('height'))])
    expect(Math.min(...sizes.flat())).toBeGreaterThanOrEqual(24)
  })
})

describe('reaching a fate’s block', () => {
  test('shrinks every other fate’s squares at once, and moves the list once the pointer rests', async () => {
    const widget = mount(LooksKept)
    await blocksOf(widget, 'missing')[0]!.trigger('pointerenter')
    const shrunk = widget.findAll('svg[role=group] rect.fill-apricot-shown').filter(rect => rect.classes('scale-70'))
    const before = noted(widget)
    await after(PAUSES.hold)
    expect([shrunk, before, noted(widget), listed(widget)])
      .toStrictEqual([[], 'Before the gauge’s first pair', 'SWOT data missing', countsOf('missing')])
  })

  test('holds the fate pressed once the pointer leaves, and presses one from the keyboard', async () => {
    const widget = mount(LooksKept)
    await blocksOf(widget, 'kept')[0]!.trigger('click')
    await blocksOf(widget, 'kept')[0]!.trigger('pointerleave')
    await after(PAUSES.reach + PAUSES.hold)
    const pressed = [noted(widget), blocksOf(widget, 'kept')[0]!.attributes('aria-pressed')]
    await blocksOf(widget, 'never')[0]!.trigger('keydown', { key: 'Enter' })
    expect([...pressed, noted(widget)]).toStrictEqual(['Kept', 'true', 'Gauge never compared'])
  })

  test('keeps the list and the note at one height whatever the fate', async () => {
    const widget = mount(LooksKept)
    const sized  = (): string[] => [widget.get('svg[role=list]').attributes('viewBox')!, widget.get('[data-note]').attributes('style')!]
    const opened = sized()
    await blocksOf(widget, 'screened')[0]!.trigger('click')
    expect(sized()).toStrictEqual(opened)
  })
})

describe('the looks in a narrow column', () => {
  test('stacks each name over its line and cuts the key’s longest name', async () => {
    const resize = resizing()
    const widget = mount(LooksKept)
    await resize(390)
    const names = widget.findAll('svg[role=list] g[role=listitem]').map(item => item.findAll('text')[0]!.attributes('x'))
    expect([names.filter(x => x !== '14'), widget.text().includes('Before the first pair')]).toStrictEqual([[], true])
  })
})
