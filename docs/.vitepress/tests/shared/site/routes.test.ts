import { expect, it } from 'vitest'

import * as routes from '../../../lib/shared/site/routes.ts'

it('closes a section route on a slash, which VitePress keys a sidebar by', () => {
  expect(routes.sectionRoute('sources')).toBe('/sources/')
})

it('reaches a page under its section, as a link on the site writes it', () => {
  expect(routes.pageRoute('sources', 'stations')).toBe('/sources/stations')
})

it.each([
  { address: '',                 file: 'index.md'            },
  { address: 'sources/',         file: 'sources/index.md'    },
  { address: 'sources/stations', file: 'sources/stations.md' }
])('serves $file at the clean address “$address” beneath the base', ({ address, file }) => {
  expect(routes.addressOf(file)).toBe(address)
})

it.each([
  { file: 'index.md',            route: '/'                 },
  { file: 'sources/index.md',    route: '/sources/'         },
  { file: 'sources/stations.md', route: '/sources/stations' }
])('builds the page a link to $route reaches from $file', ({ file, route }) => {
  expect(routes.fileOf(route)).toBe(file)
})

it('names a page’s file the way VitePress gives a page its relative path, with no leading slash', () => {
  expect(routes.sectionPage('sources', 'stations')).toBe('sources/stations.md')
})

const TITLES: Readonly<Record<string, string>> = {
  coverage : 'Gauges and Gaps',
  stations : 'Inside the Station Catalog'
}

/**
 * A sidebar keyed as the configuration keys it, holding one section whose
 * group lists `pages` after its overview.
 */
const sidebarOf = (...pages: readonly string[]) => {
  const items = [routes.OVERVIEW, ...pages.map(page => ({ link: page, text: TITLES[page] }))]
  return { '/sources/': { base: '/sources/', items: [{ items, text: 'Sources' }] } }
}

it.each([
  { listed: ['stations', 'coverage'], opens: 'stations' },
  { listed: ['coverage'],             opens: 'coverage' }
])('opens a section on the first page its sidebar lists after the overview', ({ listed, opens }) => {
  expect(routes.openerOf(sidebarOf(...listed), 'sources'))
    .toStrictEqual({ link: `/sources/${opens}`, title: TITLES[opens] })
})

it('stops where a section’s sidebar lists nothing after its overview', () => {
  expect(() => routes.openerOf(sidebarOf(), 'sources')).toThrow('lists no page after its overview')
})

it('lists every page a section’s sidebar lists after its overview, in its order', () => {
  expect(routes.pagesOf(sidebarOf('stations', 'coverage'), 'sources')).toStrictEqual([
    { link: '/sources/stations', title: TITLES['stations'] },
    { link: '/sources/coverage', title: TITLES['coverage'] }
  ])
})

it('stops where a section’s sidebar lists a page with no title', () => {
  expect(() => routes.pagesOf(sidebarOf('unnamed'), 'sources')).toThrow('a page with no link or no title')
})
