import path from 'node:path'

import type { DefaultTheme } from 'vitepress'
import { describe, expect }  from 'vitest'

import { buildNav, buildSidebar } from '../../lib/config/navigation.ts'
import { ALL_SOURCES }            from '../../lib/config/sources.ts'
import { FOCUSES }                from '../../lib/shared/paint.ts'
import { pagesDir }               from '../../lib/shared/paths.ts'
import { SECTIONS }               from '../../lib/shared/registries.ts'
import { test }                   from '../common/checkout.ts'

/** One page of a section as the checkout writes it, a first-level heading and nothing else. */
const titled = (title: string): string => `# ${title}\n`

/** The pages one section's group lists, in the order the sidebar lists them. */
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
  test('keys one group per section, its overview leading the pages it holds', ({ checkout }) => {
    const { root } = checkout({
      'docs/pages/sources/index.md'    : '# Sources\n',
      'docs/pages/sources/stations.md' : '# Where the Data Comes From\n'
    })
    expect(buildSidebar(path.join(root, 'docs', 'pages'), [{ label: 'Sources', slug: 'sources' }])).toStrictEqual({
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

  test('orders the error sources as the drawing numbers them rather than by name', ({ checkout }) => {
    const { root } = checkout({
      'docs/pages/related-work/index.md'  : titled('Related Work'),
      'docs/pages/related-work/errors.md' : titled('The Four Error Sources'),
      ...Object.fromEntries(FOCUSES.map(focus =>
        [`docs/pages/related-work/${focus}.md`, titled(`The ${focus} Page`)]))
    })
    const built = buildSidebar(path.join(root, 'docs', 'pages'), [
      { label: 'Related Work', slug: 'related-work' }
    ])
    expect(listed(built, '/related-work/')).toStrictEqual(['/', ALL_SOURCES, ...FOCUSES])
  })

  test('orders the site\'s own Related Work pages as the drawing numbers them', () => {
    expect(listed(buildSidebar(pagesDir(import.meta.url)), '/related-work/'))
      .toStrictEqual(['/', ALL_SOURCES, ...FOCUSES])
  })
})
