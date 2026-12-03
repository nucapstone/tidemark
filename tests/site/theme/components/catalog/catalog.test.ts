// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, nextTick }      from 'vue'

import * as catalog       from '../../../../../docs/.vitepress/lib/shared/catalog/catalog.ts'
import { StationCatalog } from '../../../../../docs/.vitepress/theme/components/catalog/catalog.tsx'
import { placed }         from '../../../common/catalog/catalog.ts'
import { test }           from '../../../common/harness/mounting.ts'

const GAUGE = catalog.ALONG[3]!

describe('a page opened at a gauge', () => {
  test.each([
    { said: `${catalog.placeOf(GAUGE)} held`, search: `?gauge=${GAUGE}` },
    { said: '',                               search: '?gauge=no-gauge'  },
    { said: '',                               search: ''                 }
  ])('reads out “$said” for an address reading $search', async ({ said, search }) => {
    window.history.replaceState(null, '', `/data/stations${search}#the-station-table`)
    const figure = placed()
    await nextTick()
    expect(figure.findAll('.tm-card .visually-hidden').map(line => line.text())).toStrictEqual([said])
  })
})

describe('the table the figure stands over', () => {
  test('folds the table of the columns shut beneath the ledger and the card', () => {
    const figure = mount(StationCatalog, { attachTo: document.body, slots: { default: () => [h('table', {}, 'the columns')] } })
    expect([...figure.element.children].map(child => child.tagName.toLowerCase()).at(-1)).toBe('details')
    expect([figure.get('details').attributes('open'), figure.get('details table').text()]).toStrictEqual([undefined, 'the columns'])
  })

  test('folds nothing where it stands over no table', () => {
    expect(placed().find('details').exists()).toBe(false)
  })
})
