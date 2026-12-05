// @vitest-environment happy-dom
import { type DOMWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import * as gauges                from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import { HOURLY, SIDES }          from '../../../../../docs/.vitepress/lib/shared/neighbors/neighbors.ts'
import { TwoCauses }              from '../../../../../docs/.vitepress/theme/components/neighbors/causes.tsx'
import { frames, resizing, test } from '../../../common/harness/mounting.ts'

/**
 * Each side of a gauge publishing its level high, a row of the first card.
 */
const HIGH = SIDES.filter(side => side.station !== HOURLY)

/**
 * Where a diamond sits across its card, read from the transform that moves it.
 */
const placedAt = (diamond: DOMWrapper<Element>): number =>
  Number(/translate(?:X)?\(([-\d.]+)/u.exec(diamond.attributes('style') ?? diamond.attributes('transform')!)![1])

/**
 * How far along its bar a diamond sits, its offset from the bar's start over
 * the bar's width.
 */
const alongOf = (bar: DOMWrapper<Element>, diamond: DOMWrapper<Element>): number =>
  (placedAt(diamond) - Number(bar.attributes('x'))) / Number(bar.attributes('width'))

describe('the two causes of the large target biases', () => {
  test('names on its rows only the gauges a pass crosses, the gauges the page’s filter draws', () => {
    const named = mount(TwoCauses).findAll('[data-part=row]').map(row => row.attributes('data-station')!)
    expect([named.length > 0, named.filter(one => !gauges.TRACED.some(traced => traced.station === one))])
      .toStrictEqual([true, []])
  })

  test('draws one row for each side of a gauge publishing its level high, and the brook apart beneath them', () => {
    const widget = mount(TwoCauses)
    expect(widget.findAll('[data-part=row]').map(row => row.attributes('data-station'))).toStrictEqual(HIGH.map(side => side.station))
    expect(widget.text()).toContain(SIDES.find(side => side.station === HOURLY)!.label)
  })

  test('names the neighbor and the passes of the row a press holds, and lets it go on a second press', async () => {
    const widget = mount(TwoCauses)
    const row    = widget.findAll('[data-part=row]')[1]!
    await row.trigger('click')
    expect(row.attributes('aria-pressed')).toBe('true')
    expect(widget.text()).toContain(`${HIGH[1]!.neighbor_label} · ${HIGH[1]!.passes} passes`)
    await row.trigger('keydown', { key: 'Enter' })
    expect(widget.text()).toContain('Press a gauge')
  })

  test('sets each row’s diamond along its bar at the gauge’s level above SWOT over its level above the neighbor', () => {
    const rows = mount(TwoCauses).findAll('[data-part=row]')
    expect(rows.map(row => alongOf(row.findAll('rect')[1]!, row.find('path')))).toStrictEqual(HIGH.map(side => expect.closeTo(-side.median! / side.gap, 2)))
  })

  test('sets the brook’s diamond along its bar at its level above SWOT over its level above the harbor', () => {
    const card  = mount(TwoCauses).find('svg[role=img]')
    const brook = SIDES.find(side => side.station === HOURLY)!
    expect(alongOf(card.find('rect'), card.find('path[transform]'))).toBeCloseTo(-brook.median! / brook.gap, 2)
  })

  test('folds every side’s numbers shut as a table', () => {
    expect(mount(TwoCauses).findAll('details tbody tr')).toHaveLength(SIDES.length)
  })
})

describe('the two causes in a phone’s column and in motion', () => {
  test('names its cards in short words in a phone’s column, and the neighbor and passes of the row a press holds', async () => {
    const resize = resizing()
    const widget = mount(TwoCauses)
    await resize(342)
    await widget.findAll('[data-part=row]')[0]!.trigger('click')
    expect(widget.text()).toContain('Published high')
    expect(widget.text()).toContain('Hourly r, harbor')
    expect(widget.text()).toContain(`${HIGH[0]!.neighbor_label} · ${HIGH[0]!.passes} passes`)
  })

  test('raises its bars and shows their diamonds once the page draws its first frame', async () => {
    const widget = mount(TwoCauses)
    const row    = (): DOMWrapper<Element> => widget.findAll('[data-part=row]')[0]!
    expect(row().findAll('rect')[1]!.attributes('style')).toContain('scaleX(0)')
    frames(1 / 60)
    await widget.vm.$nextTick()
    expect(row().findAll('rect')[1]!.attributes('style')).toContain('scaleX(1)')
    expect(row().find('path').classes()).toContain('opacity-100')
  })
})
