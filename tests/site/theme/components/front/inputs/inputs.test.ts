// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { h }                    from 'vue'

vi.hoisted(() => vi.resetModules())

/**
 * VitePress resolves an address against the site's own base only inside a
 * build.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  withBase: (path: string) => `/under${path}`
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.resetModules()
})

import { HOLDINGS }       from '../../../../../../docs/.vitepress/lib/shared/data/holdings.ts'
import { INPUTS, inputs } from '../../../../../../docs/.vitepress/theme/components/front/inputs/inputs.tsx'
import { test }           from '../../../../common/harness/mounting.ts'

/**
 * Where a card sets its title, the last part of its head.
 */
const TITLE = 'li > p:first-child > span:last-child'

describe('the inputs', () => {
  const words = [h('p', { class: 'said' }, 'The section’s own words.')]
  const cards = mount({ render: () => inputs(() => words) })

  test('sets one card per input in the order the comparison takes them, each with its stamps', () => {
    expect(cards.findAll(TITLE).map(title => title.text()))
      .toStrictEqual(INPUTS.map(input => input.title))
    expect(cards.findAll('li').map(card => card.findAll('.tm-stamp').map(stamp => stamp.text())))
      .toStrictEqual(INPUTS.map(input => input.stamps))
  })

  test('names every kind of data the Data overview’s table names, beside the stakeholder', () => {
    expect(INPUTS.map(input => input.title).toSorted())
      .toStrictEqual([...HOLDINGS.map(holding => holding.name), 'The stakeholder'].toSorted())
  })

  test('stands every card on a bubble of its own', () => {
    expect(cards.findAll('li').filter(card => !card.classes('tm-bubble'))).toStrictEqual([])
  })

  test('sets the two readings the sum adds wider than the rest, ahead of them', () => {
    expect(cards.findAll(TITLE.replace('li', 'li.col-span-3')).map(title => title.text()))
      .toStrictEqual(["Each gauge's series", 'The SWOT passes'])
    expect(INPUTS.slice(0, 2).filter(input => !input.adds)).toStrictEqual([])
  })

  test('links each kind of data to the page that explains it', () => {
    expect(cards.findAll(`${TITLE} > a`).map(link => [link.text(), link.attributes('href')]))
      .toStrictEqual([
        ["Each gauge's series", '/under/data/series'],
        ['The SWOT passes',     '/under/data/swot'],
        ['The station catalog', '/under/data/stations'],
        ['The pass schedule',   '/under/methods/schedule']
      ])
  })

  test('stamps a kind a fetch writes with each way it reaches its services, once each, and one the clone ships as shipped', () => {
    expect(INPUTS.map(input => input.stamps)).toStrictEqual([
      ['Public ERDDAP', 'Public API'], ['Free account'], ['Shipped'], ['Shipped'], ['By hand']
    ])
  })

  test.each(INPUTS)('says what $title provides in a full sentence', input => {
    expect(input.says).toBeHouseSentence()
  })

  test('follows the cards with the section’s own words', () => {
    expect(cards.element.lastElementChild!.className).toBe('said')
  })
})
