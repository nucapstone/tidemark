// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as catalog       from '../../../../../docs/.vitepress/lib/shared/catalog/catalog.ts'
import { CATALOG }        from '../../../../../docs/.vitepress/lib/shared/catalog/schemas.ts'
import { CompactCatalog } from '../../../../../docs/.vitepress/theme/components/catalog/compact.tsx'
import { test }           from '../../../common/harness/mounting.ts'

const GAUGE = catalog.ALONG[0]!

describe('the compact catalog card', () => {
  test('sets the chart beside the bar, the key, and the foot, without the sentence or the row along the coast', () => {
    const card = mount(CompactCatalog, { attachTo: document.body })
    const aside = card.get('[data-foot]').element.parentElement!
    expect([aside.children[0]!.getAttribute('aria-hidden'), aside.children[2], card.find('[data-along]').exists()])
      .toStrictEqual(['true', card.get('[data-foot]').element, false])
    expect([card.findAll('[data-catalog] > *'), card.findAll('.tm-stack')].map(parts => parts.length)).toStrictEqual([1, 2])
  })

  test('sets a gauge’s name on one line, cut short, so no reading stands taller than the line at rest', async () => {
    const card = mount(CompactCatalog, { attachTo: document.body })
    await card.get('.tr-gauge').trigger('click')
    expect(card.get('[data-named]').classes()).toEqual(expect.arrayContaining(['basis-full', 'truncate']))
  })

  test('draws its chart at the compact height', () => {
    const plate = mount(CompactCatalog, { attachTo: document.body }).get('[data-catalog] svg')
    expect(plate.attributes('viewBox')?.split(' ').at(-1)).toBe(String(CATALOG.chart.compact))
  })

  test('sets its key’s rows apart from the buttons a reader presses, since the pins take the keyboard', () => {
    const rows = mount(CompactCatalog, { attachTo: document.body }).findAll('[data-row]')
    expect(rows.map(row => row.element.tagName)).toStrictEqual(rows.map(() => 'SPAN'))
  })

  test('says which gauge a reader holds and where it stands, and reads its name out', async () => {
    const card = mount(CompactCatalog, { attachTo: document.body })
    await card.get(`.tr-gauge[data-station="${GAUGE}"]`).trigger('click')
    expect(card.emitted('held')).toStrictEqual([[{ gauge: GAUGE, place: catalog.placeOf(GAUGE) }]])
    expect(card.get('.visually-hidden').text()).toBe(`${catalog.placeOf(GAUGE)} held`)
    expect(card.get('.visually-hidden').attributes('aria-live')).toBe('polite')
  })

  test('says nothing as a reader lets the held gauge go', async () => {
    const card = mount(CompactCatalog, { attachTo: document.body })
    const pin  = card.get(`.tr-gauge[data-station="${GAUGE}"]`)
    await pin.trigger('click')
    await pin.trigger('click')
    expect(card.emitted('held')).toHaveLength(1)
    expect(card.get('.visually-hidden').text()).toBe('')
  })
})
