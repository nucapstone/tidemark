// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { h }                      from 'vue'

vi.hoisted(() => vi.resetModules())

/**
 * VitePress resolves an address against the site's own base only inside a
 * build.
 */
vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.resetModules()
})

import { JOINS, TABLES, TOLD, holdersOf, routeOf } from '../../../../../docs/.vitepress/lib/shared/data/holdings.ts'
import { listed }                                  from '../../../../../docs/.vitepress/lib/shared/common/listed.ts'
import { JOINED }                                  from '../../../../../docs/.vitepress/lib/shared/tables/drawings.ts'
import { DataKey }                                 from '../../../../../docs/.vitepress/theme/components/tables/keyed.tsx'
import { pointing, test }                          from '../../../common/harness/mounting.ts'

/**
 * The key on the page itself, where a press anywhere reaches the window,
 * standing over the table of the columns it keys where `table` holds one.
 */
const placed = (table?: string): VueWrapper => mount(DataKey, {
  attachTo : document.body,
  slots    : table === undefined ? {} : { default: () => [h('table', {}, table)] }
})

describe('the key of the columns the tables join on', () => {
  test('sets a tile out for every join, naming it and what it holds where the tables join on it', () => {
    const key = placed()
    expect(key.findAll('.tm-key-tile').map(tile => [tile.attributes('data-entry'), tile.get('.tm-key-head').text(), tile.get('.tm-key-told').text()]))
      .toStrictEqual(JOINS.map(join => [join, join, TOLD.get(join)]))
  })

  test('draws each join in its own mark', () => {
    const drawn = placed().findAll('.tm-key-drawn').map(mark => mark.element.innerHTML)
    const fresh = JOINS.map(join => Object.assign(document.createElement('span'), { innerHTML: JOINED[join]! }).innerHTML)
    expect(drawn).toStrictEqual(fresh)
  })

  test.each(JOINS)('lights the tile of %s a reader reaches', async join => {
    const key = placed()
    await pointing(`.tm-key-tile[data-entry="${join}"]`)
    expect(key.findAll('.tm-key-lit').map(tile => tile.attributes('data-entry'))).toStrictEqual([join])
  })

  test('folds the table it stands over shut beneath the tiles', () => {
    const key = placed('the join columns')
    expect([key.get('details').attributes('open'), key.get('details table').text()]).toStrictEqual([undefined, 'the join columns'])
  })

  test('sets out a row for every table, each going to its section under its own page\'s title', () => {
    expect(placed().findAll('nav a').map(row => row.attributes('href')))
      .toStrictEqual(TABLES.map(table => `/under${routeOf(table)}`))
  })

  test('counts each table\'s columns and marks the column of each shared key it holds', () => {
    expect(placed().findAll('nav a').map(row => [
      row.get('.caps').text(),
      [...row.element.children].slice(3).map(cell => cell.querySelector('[role="img"]') !== null)
    ])).toStrictEqual(TABLES.map(table => [`${table.columns} columns`, JOINS.map(key => table.keys.includes(key))]))
  })

  test.each(JOINS)('lights the tables holding %s once a reader reaches its tile, and names them', async join => {
    const key = placed()
    await pointing(`.tm-key-tile[data-entry="${join}"]`)
    expect(key.findAll('nav a').map(row => row.classes('opacity-30')))
      .toStrictEqual(TABLES.map(table => !holdersOf(join).includes(table)))
    expect(key.get('[aria-live="polite"] .tm-stack-now').text()).toBe(`${join} joins ${listed(holdersOf(join).map(table => table.title))}.`)
  })
})
