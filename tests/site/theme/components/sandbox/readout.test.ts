// @vitest-environment happy-dom
import { mount }                    from '@vue/test-utils'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { h }                        from 'vue'

vi.hoisted(() => vi.resetModules())

// VitePress resolves an address against the site's base only inside a running site.
vi.mock('vitepress', async original => ({ ...await original<object>(), withBase: (path: string) => path }))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.resetModules()
})

import { readout }                  from '../../../../../docs/.vitepress/theme/components/sandbox/readout.tsx'
import { PUBLISHED, built, listed } from '../../../common/sandbox/built.ts'

/**
 * The glass as it names the ring visual, with no replay read.
 */
const glassOf = () => mount(() => h('div', readout(listed.find(each => each.key === 'ring')!, {
  built    : PUBLISHED,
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
})
