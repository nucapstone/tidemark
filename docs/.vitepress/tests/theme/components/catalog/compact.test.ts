// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as catalog          from '../../../../lib/shared/catalog/catalog.ts'
import { CATALOG }           from '../../../../lib/shared/catalog/schemas.ts'
import { CompactCatalog }    from '../../../../theme/components/catalog/compact.ts'
import { test }              from '../../../common/harness/mounting.ts'

const GAUGE = catalog.ALONG[0]!

describe('the compact catalog card', () => {
  test('sets the chart beside the bar, the key, and the foot, without the sentence or the row along the coast', () => {
    const card = mount(CompactCatalog, { attachTo: document.body })
    expect(card.classes('tm-catalog-compact')).toBe(true)
    expect(card.get('.tm-catalog-aside').element.children[0]!.className).toBe('tm-catalog-bar')
    expect(['.tm-catalog-lead', '.tm-catalog-along', '.tm-catalog-sea'].map(part => card.find(part).exists()))
      .toStrictEqual([false, false, false])
  })

  test('draws its chart at the compact height', () => {
    const plate = mount(CompactCatalog, { attachTo: document.body }).get('.tm-catalog-plate svg')
    expect(plate.attributes('viewBox')?.split(' ').at(-1)).toBe(String(CATALOG.chart.compact))
  })

  test('sets its key’s rows apart from the buttons a reader presses, since the pins take the keyboard', () => {
    const rows = mount(CompactCatalog, { attachTo: document.body }).findAll('.tm-catalog-key-row')
    expect(rows.map(row => row.element.tagName)).toStrictEqual(rows.map(() => 'SPAN'))
  })

  test('says which gauge a reader holds and where it stands, and reads its name out', async () => {
    const card = mount(CompactCatalog, { attachTo: document.body })
    await card.get(`.tm-pin[data-station="${GAUGE}"]`).trigger('click')
    expect(card.emitted('held')).toStrictEqual([[{ gauge: GAUGE, place: catalog.placeOf(GAUGE) }]])
    expect(card.get('.visually-hidden').text()).toBe(`${catalog.placeOf(GAUGE)} held`)
    expect(card.get('.visually-hidden').attributes('aria-live')).toBe('polite')
  })

  test('says nothing as a reader lets the held gauge go', async () => {
    const card = mount(CompactCatalog, { attachTo: document.body })
    const pin  = card.get(`.tm-pin[data-station="${GAUGE}"]`)
    await pin.trigger('click')
    await pin.trigger('click')
    expect(card.emitted('held')).toHaveLength(1)
    expect(card.get('.visually-hidden').text()).toBe('')
  })
})
