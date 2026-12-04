// @vitest-environment happy-dom
import { PAUSES }           from '@tidemark/kit/drawing'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h }                from 'vue'

import { COLUMNS, heldBy }       from '../../../../../docs/.vitepress/theme/components/tables/columns.tsx'
import { LevelHeld }             from '../../../../../docs/.vitepress/theme/components/tables/held.tsx'
import { after, pointing, test } from '../../../common/harness/mounting.ts'

/**
 * The level-holding sheet on the page over the section's own table.
 */
const placed = () => mount(LevelHeld, { attachTo: document.body, slots: { default: () => [h('table', {}, 'the samples')] } })

/** The words beneath the sheet that a reader sees. */
const said = (sheet: ReturnType<typeof placed>): string => sheet.find('[aria-live] > .visible').text()

describe('the levels holding the samples’ columns', () => {
  test('set every column of the table out beside its pips, the first held at first', () => {
    const sheet = placed()
    expect([sheet.findAll('button').length, said(sheet).startsWith(COLUMNS[0]!.name.slice(0, 4))]).toStrictEqual([COLUMNS.length, true])
  })

  test('read out the column a reader reaches, and the one held once they leave', async () => {
    const sheet = placed()
    const other = sheet.findAll('button')[3]!
    await other.trigger('pointerenter')
    const reached = said(sheet)
    await other.trigger('pointerleave')
    await after(PAUSES.reach)
    expect([reached === said(sheet), said(sheet).startsWith(COLUMNS[0]!.name.slice(0, 4))]).toStrictEqual([false, true])
  })

  test('dim every column a lit holder leaves, and say what that holder is', async () => {
    const sheet = placed()
    await pointing('.tm-key-tile')
    expect([sheet.findAll('.tm-key-lit').length, sheet.findAll('button[class*="opacity"]').length > 0, said(sheet).length > 0]).toStrictEqual([1, true, true])
  })

  test('read as the Expert source’s only the columns `Held.EXPERT` declares', () => {
    expect(heldBy('expert').map(column => column.name).toSorted())
      .toStrictEqual(['dac', 'distance_to_coast', 'load_tide_fes', 'mean_sea_surface_cnescls', 'ocean_tide_fes', 'pole_tide', 'solid_earth_tide', 'swh_karin'])
  })

  test('fold the page’s own table shut beneath the sheet', () => {
    expect(placed().find('details table').text()).toBe('the samples')
  })
})
