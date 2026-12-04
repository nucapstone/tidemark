// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import { TABLES, type Table, holdersOf } from '../../../../../docs/.vitepress/lib/shared/data/holdings.ts'
import { listed }                        from '../../../../../docs/.vitepress/lib/shared/common/listed.ts'
import { TablePlate }                    from '../../../../../docs/.vitepress/theme/components/tables/plate.tsx'
import { pointing, test }                from '../../../common/harness/mounting.ts'

/**
 * The plate of `table`, on the page itself, where a press anywhere reaches the
 * window.
 */
const plated = (table: Table): VueWrapper => mount(TablePlate, { attachTo: document.body, props: { of: table.anchor } })

describe('the plate opening a table\'s section', () => {
  test.each(TABLES.map(table => [table.title, table] as const))('sets out what one row of %s is, its count, and its keys', (_, table) => {
    const plate = plated(table)
    expect([
      plate.get('figure p:nth-of-type(2)').text(),
      plate.get('b').text(),
      plate.findAll('[data-entry]').map(chip => chip.attributes('data-entry'))
    ]).toStrictEqual([table.row, String(table.columns), [...table.keys]])
  })

  test.each(TABLES.filter(table => table.keys.length > 0).map(table => [table.title, table] as const))('says at rest how many other tables %s shares each key with', (_, table) => {
    expect(plated(table).get('[aria-live="polite"] .tm-stack-now').text())
      .toBe(`Shares ${listed(table.keys.map(key => `${key} with ${holdersOf(key).length - 1}`))} other tables.`)
  })

  test.each(TABLES.flatMap(table => table.keys.map(key => [table.title, key, table] as const)))('names every other table %s joins on %s once its chip is reached', async (_, key, table) => {
    const plate = plated(table)
    await pointing(`[data-entry="${key}"]`)
    expect(plate.get('[aria-live="polite"] .tm-stack-now').text())
      .toBe(`${key} also keys ${listed(holdersOf(key).filter(other => other !== table).map(other => other.title))}.`)
  })

  test('says a table holding no shared key joins no other', () => {
    const lone = TABLES.find(table => table.keys.length === 0)!
    expect(plated(lone).get('[aria-live="polite"] .tm-stack-now').text()).toBe('Joins no other table on a shared key.')
  })
})
