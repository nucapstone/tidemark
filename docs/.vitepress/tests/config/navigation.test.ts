import { type DefaultTheme, createMarkdownRenderer, disposeMdItInstance } from 'vitepress'
import { describe, expect } from 'vitest'

import { buildNav, buildSidebar } from '../../lib/config/navigation.ts'
import { ALL_SOURCES }            from '../../lib/config/sources.ts'
import { FOCUSES }                from '../../lib/shared/drawing/paint.ts'
import { pagesDir }               from '../../lib/shared/site/paths.ts'
import { SECTIONS }               from '../../lib/shared/site/registries.ts'
import { test }                   from '../common/checkout.ts'

const pages = pagesDir(import.meta.url)

const listed = (built: DefaultTheme.SidebarMulti, route: string): (string | undefined)[] => {
  const group = built[route]!
  const items = Array.isArray(group) ? group : group.items
  return (items[0]?.items ?? []).map(item => item.link)
}

const titled = (title: string): string => `# ${title}\n`

describe('buildNav', () => {
  test('links each registered section and marks it active only beneath its own route', () => {
    expect(buildNav()).toStrictEqual(SECTIONS.map(({ label, slug }) =>
      ({ activeMatch: `^/${slug}/`, link: `/${slug}/`, text: label })))
  })
})

describe('buildSidebar', () => {
  test('keys one group per section, its overview leading the pages it holds', async ({ checkout }) => {
    const { metaUrl } = checkout({
      'docs/pages/sources/index.md'    : '# Data Sources\n',
      'docs/pages/sources/stations.md' : '# Where the Data Comes From\n'
    })
    const built = await buildSidebar(pagesDir(metaUrl), [{ label: 'Data Sources', slug: 'sources' }])
    expect(built).toStrictEqual({
      '/sources/': {
        base  : '/sources/',
        items : [{
          items : [{ link: '/', text: 'Overview' }, { link: 'stations', text: 'Where the Data Comes From' }],
          text  : 'Data Sources'
        }]
      }
    })
  })

  test('orders the error sources as the drawing numbers them rather than by name', async ({ checkout }) => {
    const { metaUrl } = checkout({
      'docs/pages/related-work/errors.md' : titled('The Four Error Sources'),
      'docs/pages/related-work/index.md'  : titled('Prior Studies'),
      ...Object.fromEntries(FOCUSES.map(focus =>
        [`docs/pages/related-work/${focus}.md`, titled(`The ${focus} Page`)]))
    })
    const built = await buildSidebar(pagesDir(metaUrl), [{ label: 'Prior Studies', slug: 'related-work' }])
    expect(listed(built, '/related-work/')).toStrictEqual(['/', ALL_SOURCES, ...FOCUSES])
  })

  test('releases the renderer it reads through, so the site builds one carrying its rules', async () => {
    const before = await createMarkdownRenderer(pages)
    await buildSidebar(pages)
    const after = await createMarkdownRenderer(pages)
    disposeMdItInstance()
    expect(after).not.toBe(before)
  })

  test('orders the site’s own Prior Studies pages as the drawing numbers them', async () => {
    expect(listed(await buildSidebar(pages), '/related-work/'))
      .toStrictEqual(['/', ALL_SOURCES, ...FOCUSES])
  })

  test('leads Data Sources with the catalog, since the gauges page opens by pointing back to it', async () => {
    expect(listed(await buildSidebar(pages), '/sources/'))
      .toStrictEqual(['/', 'stations', 'coverage', 'series', 'swot'])
  })
})
