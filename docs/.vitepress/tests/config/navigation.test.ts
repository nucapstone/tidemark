import { type DefaultTheme, createMarkdownRenderer, disposeMdItInstance } from 'vitepress'
import { describe, expect } from 'vitest'

import { buildNav, buildSidebar } from '../../lib/config/navigation.ts'
import { ALL_SOURCES }            from '../../lib/config/sources.ts'
import { FOCUSES }                from '../../lib/shared/drawing/paint.ts'
import { pagesDir }               from '../../lib/shared/site/paths.ts'
import { SECTIONS }               from '../../lib/shared/site/registries.ts'
import { test }                   from '../common/harness/checkout.ts'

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
      'docs/pages/data/index.md'    : '# Data\n',
      'docs/pages/data/stations.md' : '# Where the Data Comes From\n'
    })
    const built = await buildSidebar(pagesDir(metaUrl), [{ label: 'Data', slug: 'data' }])
    expect(built).toStrictEqual({
      '/data/': {
        base  : '/data/',
        items : [{
          items : [{ link: '/', text: 'Overview' }, { link: 'stations', text: 'Where the Data Comes From' }],
          text  : 'Data'
        }]
      }
    })
  })

  test('orders the error sources as their table numbers them rather than by name', async ({ checkout }) => {
    const { metaUrl } = checkout({
      'docs/pages/studies/errors.md' : titled('The Four Error Sources'),
      'docs/pages/studies/index.md'  : titled('Studies'),
      ...Object.fromEntries(FOCUSES.map(focus =>
        [`docs/pages/studies/${focus}.md`, titled(`The ${focus} Page`)]))
    })
    const built = await buildSidebar(pagesDir(metaUrl), [{ label: 'Studies', slug: 'studies' }])
    expect(listed(built, '/studies/')).toStrictEqual(['/', ALL_SOURCES, ...FOCUSES])
  })

  test('releases the renderer it reads through, so the site builds one carrying its rules', async () => {
    const before = await createMarkdownRenderer(pages)
    await buildSidebar(pages)
    const after = await createMarkdownRenderer(pages)
    disposeMdItInstance()
    expect(after).not.toBe(before)
  })

  test('orders the site’s own Studies pages as their table numbers them', async () => {
    expect(listed(await buildSidebar(pages), '/studies/'))
      .toStrictEqual(['/', ALL_SOURCES, ...FOCUSES])
  })

  test.each([
    { order: ['/', 'stations', 'series', 'swot', 'records'], route: '/data/'      },
    { order: ['/', 'clone', 'commands', 'tasks', 'gates', 'sandbox/'], route: '/reproduce/' }
  ])('leads $route with the pages a reader meets first rather than by name', async ({ order, route }) => {
    expect(listed(await buildSidebar(pages), route)).toStrictEqual(order)
  })
})

describe('a section holding its overview alone', () => {
  test('lists a section holding its overview alone under that page’s own title', async ({ checkout }) => {
    const { metaUrl } = checkout({ 'docs/pages/identity/index.md': titled('The Visual Identity') })
    const built       = await buildSidebar(pagesDir(metaUrl), [{ label: 'Identity', slug: 'identity' }])
    expect(built['/identity/']).toStrictEqual({
      base  : '/identity/',
      items : [{ items: [{ link: '/', text: 'The Visual Identity' }], text: 'Identity' }]
    })
  })
})
