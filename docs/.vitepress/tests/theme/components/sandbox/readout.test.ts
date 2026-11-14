// @vitest-environment happy-dom
import { mount }                    from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { h }                        from 'vue'

// VitePress resolves an address against the site's base only inside a running site.
vi.mock('vitepress', async original => ({ ...await original<object>(), withBase: (path: string) => path }))

import type { Provenance }                    from '../../../../lib/shared/sandbox/schemas.ts'
import { readout }                            from '../../../../theme/components/sandbox/readout.tsx'
import { DRAFTING, PUBLISHED, built, listed } from '../../../common/sandbox/built.ts'

/**
 * The glass as it names the ring visual, with no replay read.
 */
const glassOf = (standing: Provenance = PUBLISHED) => mount(() => h('div', readout(listed.find(each => each.key === 'ring')!, {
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

  it.each([
    { provenance: DRAFTING,  word: 'Unreleased' },
    { provenance: PUBLISHED, word: 'Release'    }
  ])('sets one row under $word holding the build’s release as one chip', ({ provenance, word }) => {
    const rows = glassOf(provenance).findAll('[data-row]').slice(2, 3)
    expect(rows.map(row => [row.find('[data-word]').text(), row.findAll('[data-chip=release]').map(chip => chip.text())]))
      .toStrictEqual([[word, [built.release]]])
  })
})
