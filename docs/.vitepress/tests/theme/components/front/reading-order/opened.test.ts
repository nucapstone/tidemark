// @vitest-environment happy-dom
import { flushPromises, mount }         from '@vue/test-utils'
import { describe, expect, vi }         from 'vitest'
import { defineComponent, h, reactive } from 'vue'

/**
 * VitePress resolves a link against the site's own base only inside a build.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  withBase: (path: string) => `/under${path}`
}))

import { SECTIONS }               from '../../../../../lib/shared/site/registries.ts'
import { openedStack, usePlates } from '../../../../../theme/components/front/reading-order/opened.ts'
import { test }                   from '../../../../common/mounting.ts'
import { PLATED, platesOf }       from '../../../../common/plates.ts'

/**
 * Each section beside its place in the reading order, as a case a table of
 * tests runs over.
 */
const CASES = SECTIONS.map((section, index) => ({ index, section }))

const stacked = (at: number, ...indices: readonly number[]) =>
  mount({ render: () => h('div', [openedStack(at, platesOf(...indices))]) })

/**
 * A component holding the plates of every section `reached` names, which a test
 * reads back.
 */
function loading(reached: Set<number>): { plates: () => ReadonlyMap<number, unknown> } {
  let plates: ReadonlyMap<number, unknown> = new Map()
  mount(defineComponent({ setup: () => { plates = usePlates(reached); return () => h('div') } }))
  return { plates: () => plates }
}

describe('the opened pages', () => {
  test('lays one layer for each section loaded, showing the one the water rises to', () => {
    const layers = stacked(1, 0, 1).findAll('.tm-reading-layer')
    expect(layers.map(layer => [layer.attributes('data-section'), layer.classes('tm-reading-shown')]))
      .toStrictEqual([['0', false], ['1', true]])
  })

  test.for(CASES)(
    'opens $section.label on its opening page, its minutes, and its first lines',
    ({ index }) => {
      const plate  = PLATED.get(index)!
      const opened = stacked(index, index)
      expect(opened.get('.tm-opened-head').text()).toBe(`Opens on · ${plate.opener.minutes} min`)
      expect(opened.get('.tm-opened-title').attributes('href')).toBe(`/under${plate.opener.link}`)
      expect(opened.get('.tm-opened-text').element.innerHTML).toBe(plate.lines)
    }
  )

  test('lists every other page of a section with its minutes, the overview left out', () => {
    const rows = stacked(1, 1).findAll('.tm-opened-page')
    expect(rows.map(row => [row.attributes('href'), row.text()])).toStrictEqual(PLATED.get(1)!.others
      .map(page => [`/under${page.link}`, `${page.title}${page.minutes} min`]))
  })

  test.for(CASES.filter(({ index }) => PLATED.get(index)!.others.length > 0))(
    'heads the other pages of $section.label with the section’s own name',
    ({ index, section }) => {
      const head = stacked(index, index).get('.tm-opened-also .tm-opened-head')
      expect(head.text()).toBe(`Also in ${section.label}`)
    }
  )

  test('leaves the list out of a section whose only other page is its overview', () => {
    expect(stacked(0, 0).find('.tm-opened-also').exists()).toBe(false)
  })
})

describe('loading the plates', () => {
  test('loads the plate of each section reached once the page is mounted, and of no other', async () => {
    const reached    = reactive(new Set([0]))
    const { plates } = loading(reached)
    await flushPromises()
    const first = [...plates().keys()]
    reached.add(4)
    await flushPromises()
    expect([first, [...plates().keys()].toSorted()]).toStrictEqual([[0], [0, 4]])
  })

  test('loads a section’s plate once however often it is reached', async () => {
    const reached    = reactive(new Set([3]))
    const { plates } = loading(reached)
    await flushPromises()
    const loaded = plates().get(3)
    reached.add(3)
    reached.add(2)
    await flushPromises()
    expect(plates().get(3)).toBe(loaded)
  })
})
