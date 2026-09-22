import path from 'node:path'

import type { DefaultTheme, MarkdownRenderer }         from 'vitepress'
import { createMarkdownRenderer, disposeMdItInstance } from 'vitepress'
import { describe, expect, vi }                        from 'vitest'

import { buildNav, buildSidebar } from '../../lib/config/navigation.ts'
import { ALL_SOURCES }            from '../../lib/config/sources.ts'
import { FOCUSES }                from '../../lib/shared/paint.ts'
import { pagesDir }               from '../../lib/shared/paths.ts'
import { SECTIONS }               from '../../lib/shared/registries.ts'
import { test }                   from '../common/checkout.ts'

const titled = (title: string): string => `# ${title}\n`

const listed = (built: DefaultTheme.SidebarMulti, route: string): (string | undefined)[] => {
  const group = built[route]!
  const items = Array.isArray(group) ? group : group.items
  return (items[0]?.items ?? []).map(item => item.link)
}

describe('buildNav', () => {
  test('links each registered section and marks it active only beneath its own route', () => {
    expect(buildNav()).toStrictEqual(SECTIONS.map(({ label, slug }) =>
      ({ activeMatch: `^/${slug}/`, link: `/${slug}/`, text: label })))
  })
})

describe('buildSidebar', () => {
  test('keys one group per section, its overview leading the pages it holds', async ({ checkout }) => {
    const { root } = checkout({
      'docs/pages/sources/index.md'    : '# Sources\n',
      'docs/pages/sources/stations.md' : '# Where the Data Comes From\n'
    })
    const built = await buildSidebar(path.join(root, 'docs', 'pages'), [
      { label: 'Sources', slug: 'sources' }
    ])
    expect(built).toStrictEqual({
      '/sources/': {
        base  : '/sources/',
        items : [{
          items : [
            { link: '/',        text: 'Overview'                  },
            { link: 'stations', text: 'Where the Data Comes From' }
          ],
          text  : 'Sources'
        }]
      }
    })
  })

  test('orders the error sources as the drawing numbers them rather than by name', async ({ checkout }) => {
    const { root } = checkout({
      'docs/pages/related-work/index.md'  : titled('Related Work'),
      'docs/pages/related-work/errors.md' : titled('The Four Error Sources'),
      ...Object.fromEntries(FOCUSES.map(focus =>
        [`docs/pages/related-work/${focus}.md`, titled(`The ${focus} Page`)]))
    })
    const built = await buildSidebar(path.join(root, 'docs', 'pages'), [
      { label: 'Related Work', slug: 'related-work' }
    ])
    expect(listed(built, '/related-work/')).toStrictEqual(['/', ALL_SOURCES, ...FOCUSES])
  })

  test('leaves the site to build its own renderer, carrying the rules the site adds', async () => {
    await buildSidebar(pagesDir(import.meta.url))
    const config = vi.fn<(md: MarkdownRenderer) => void>()
    await createMarkdownRenderer(pagesDir(import.meta.url), { config })
    disposeMdItInstance()
    expect(config).toHaveBeenCalledOnce()
  })

  test('orders the site’s own Related Work pages as the drawing numbers them', async () => {
    expect(listed(await buildSidebar(pagesDir(import.meta.url)), '/related-work/'))
      .toStrictEqual(['/', ALL_SOURCES, ...FOCUSES])
  })
})
