// @vitest-environment happy-dom
import { mount }                    from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { h }                        from 'vue'

// VitePress resolves an address against the site's base only inside a running site.
vi.mock('vitepress', async original => ({ ...await original<object>(), withBase: (path: string) => path }))

import { DATA, type Provenance }                               from '../../../../lib/shared/sandbox/schemas.ts'
import { readout }                                             from '../../../../theme/components/sandbox/readout.tsx'
import { DRAFTING, LATER, MIDWEEK, built, listed, stationsAt } from '../../../common/sandbox/built.ts'

/**
 * The glass as it names the ring visual, with no replay read.
 */
const glassOf = (standing: Provenance = MIDWEEK) => mount(() => h('div', readout(listed.find(each => each.key === 'ring')!, {
  built    : standing,
  replayed : null,
  titles   : new Map(),
  visuals  : listed
})))

describe('what the glass names of a visual', () => {
  it('sets the commit the build read as one link to its tree', () => {
    const row = glassOf().findAll('[data-row]').find(each => each.find('[data-word]').text() === 'Commit')!
    expect(row.findAll('a').map(link => [link.text(), link.attributes('href')]))
      .toStrictEqual([[built.commit.slice(0, 7), `${built.repository}/tree/${built.commit}`]])
  })

  it('sets one row of the releases a visual’s files name, a chip for each', () => {
    stationsAt(LATER)
    const rows = glassOf().findAll('[data-row]').filter(row => row.find('[data-word]').text() === 'Release')
    expect(rows.map(row => row.findAll('[data-chip=release]').map(chip => chip.text())))
      .toStrictEqual([[DATA['schedule.json'].release, LATER]])
  })

  it('sets a row of its own for an unreleased release beside a published one, each a release chip', () => {
    stationsAt(LATER)
    const rows = glassOf(DRAFTING).findAll('[data-row]').slice(2, 4)
    expect(rows.map(row => [row.find('[data-word]').text(), row.findAll('[data-chip=release]').map(chip => chip.text())]))
      .toStrictEqual([['Unreleased', [DATA['schedule.json'].release]], ['Release', [LATER]]])
  })
})
