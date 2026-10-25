// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { h }                      from 'vue'

import { JOINS, TOLD }    from '../../../../lib/shared/data/holdings.ts'
import { JOINED }         from '../../../../lib/shared/tables/drawings.ts'
import { DataKey }        from '../../../../theme/components/tables/keyed.ts'
import { pointing, test } from '../../../common/harness/mounting.ts'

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

  test('folds nothing where it stands over no table', () => {
    expect(placed().find('details').exists()).toBe(false)
  })
})
