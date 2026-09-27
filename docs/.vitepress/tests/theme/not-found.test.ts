// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { SECTIONS }        from '../../lib/shared/registries.ts'
import { sectionPage }     from '../../lib/shared/routes.ts'
import { notFound }        from '../../theme/components/not-found.ts'
import { test }            from '../common/mounting.ts'
import { PAGES, pageFile } from '../common/pages.ts'

/**
 * A section the registry might gain later, which no page answers to.
 */
const ADDED = { asks: 'What a section added later answers', label: 'Later', slug: 'later' }
const BASE  = vi.hoisted(() => '/under')

/**
 * VitePress resolves this against the site's own base only inside a build.
 */
vi.mock('vitepress', () => ({ withBase: (path: string) => `${BASE}${path}` }))

/**
 * The page as a reader meets it, which takes no props and holds no state.
 */
const page = mount(notFound)
/**
 * Every address the page links, as the route it names beneath the site's base.
 */
const routes = page.findAll('a').map(link => link.attributes('href')!.slice(BASE.length))

/**
 * Whether a page the site builds sits in one of the sections the registry
 * declares.
 */
const sectioned = (file: string): boolean => SECTIONS.some(({ slug }) => file.startsWith(`${slug}/`))

describe('the page a reader meets at an address the site carries no page for', () => {
  test('says plainly that the site has no page at the address', () => {
    expect(page.get('h1').text()).toBe('Page Not Found')
    expect(page.get('p').text()).toMatch(/^This site has no page at the address you reached\./u)
  })

  test('leads back to the front page first', () => {
    expect(routes[0]).toBe('/')
  })

  test('names every section the registry declares, in reading order, beside what it answers', () => {
    const rows = page.findAll('li').map(row => [row.get('a').text(), row.get('span').text()])
    expect(rows).toStrictEqual(SECTIONS.map(({ asks, label }) => [label, asks]))
  })

  test('lists a section the registry gains later, with no edit to the page', async () => {
    vi.doMock('../../lib/shared/registries.ts', async original =>
      ({ SECTIONS: [...(await original<{ SECTIONS: readonly object[] }>()).SECTIONS, ADDED] }))
    vi.resetModules()
    const later = mount((await import('../../theme/components/not-found.ts')).notFound)
    expect(later.findAll('li').at(-1)!.get('a').text()).toBe(ADDED.label)
    vi.doUnmock('../../lib/shared/registries.ts')
  })

  test('stands by what it says of the sections, that they hold every other page the site builds', () => {
    expect(page.text()).toContain('the sections below, which hold every other page on the site')
    expect(PAGES.filter(file => !sectioned(file))).toStrictEqual([pageFile('/')])
  })

  // The build checks Markdown links alone, and `404.html` ships an empty app root, so neither link
  // check reads these.
  test.for(routes)('links %s to a page that exists', route => {
    expect(route).toLeadToAPage()
  })

  test('links each section to its own overview', () => {
    const overviews = SECTIONS.map(({ slug }) => sectionPage(slug, 'index'))
    expect(routes.slice(1).map(pageFile)).toStrictEqual(overviews)
  })

  test('holds its links to a check that refuses an address the site carries no page for', () => {
    expect(`/${ADDED.slug}/`).not.toLeadToAPage()
  })
})
