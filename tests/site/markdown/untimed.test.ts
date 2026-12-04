import type { MarkdownOptions }     from 'vitepress'
import { afterAll, describe, expect, it, vi } from 'vitest'

import config        from '../../../docs/.vitepress/config.ts'
import { rendering } from '../../../docs/.vitepress/lib/config/rendering.ts'
import { untimed }   from '../../../docs/.vitepress/lib/markdown/untimed.ts'
import { pagesDir }  from '../../../docs/.vitepress/lib/shared/site/paths.ts'

vi.hoisted(() => vi.resetModules())
vi.mock(import('../../../docs/.vitepress/lib/config/visuals.ts'), async original => ({
  ...await original(),
  replayable: () => [{ bytes: 5.3e9, published: '2026-11-14T21:38:44Z', tag: '1.3.0' }]
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('../../../docs/.vitepress/lib/config/visuals.ts')
  vi.resetModules()
})

/**
 * The block `rendering` highlights, in a language whose grammar splits the line
 * into tokens.
 */
const highlighted = (options?: MarkdownOptions): Promise<string> =>
  rendering(pagesDir(import.meta.url), md => md.renderAsync('```bash\nmise run site:build -- --help\n```\n'), options)

/**
 * Runs the clock past any limit on a line each time something reads it.
 */
function jumping(): void {
  let now = 0
  vi.spyOn(Date, 'now').mockImplementation(() => (now += 1000))
}

describe('a code block’s highlighting', () => {
  it('runs with no limit on a line in the site’s own renderer', () => {
    expect(config.markdown?.codeTransformers).toContain(untimed)
  })

  it('reads the same under a clock running past Shiki’s limit on every line', async () => {
    const settled = await highlighted()
    jumping()
    expect(await highlighted()).toBe(settled)
  })

  it('stops partway through the line under that clock where the limit stands', async () => {
    const settled = await highlighted()
    jumping()
    expect(await highlighted({ codeTransformers: [] })).not.toBe(settled)
  })
})
