import { expect, it } from 'vitest'

import * as routes from '../../../../docs/.vitepress/lib/shared/site/routes.ts'
import { SIDEBAR } from '../../common/site/sidebar.ts'

it('closes a section route on a slash, which VitePress keys a sidebar by', () => {
  expect(routes.sectionRoute('data')).toBe('/data/')
})

it('reaches a page under its section, as a link on the site writes it', () => {
  expect(routes.pageRoute('data', 'stations')).toBe('/data/stations')
})

it.each([
  { address: '',                file: 'index.md'           },
  { address: 'data/',         file: 'data/index.md'    },
  { address: 'data/stations', file: 'data/stations.md' }
])('serves $file at the clean address “$address” beneath the base', ({ address, file }) => {
  expect(routes.addressOf(file)).toBe(address)
})

it.each([
  { file: 'index.md',           route: '/'                },
  { file: 'data/index.md',    route: '/data/'         },
  { file: 'data/stations.md', route: '/data/stations' }
])('builds the page a link to $route reaches from $file', ({ file, route }) => {
  expect(routes.fileOf(route)).toBe(file)
})

it('names a page’s file the way VitePress gives a page its relative path, with no leading slash', () => {
  expect(routes.sectionPage('data', 'stations')).toBe('data/stations.md')
})

const TITLES: Readonly<Record<string, string>> = {
  series   : 'The Gauge Series',
  stations : 'Inside the Station Catalog'
}

/**
 * A sidebar keyed as the configuration keys it, holding one section whose
 * group lists `pages` after its overview.
 */
const sidebarOf = (...pages: readonly string[]) => {
  const items = [routes.OVERVIEW, ...pages.map(page => ({ link: page, text: TITLES[page] }))]
  return { '/data/': { base: '/data/', items: [{ items, text: 'Data' }] } }
}

/**
 * A sidebar holding one section whose group lists `items` alone, as the
 * configuration lists a section holding its overview alone.
 */
const groupOf = (items: readonly { link: string, text: string }[]) =>
  ({ '/identity/': { base: '/identity/', items: [{ items: [...items], text: 'Identity' }] } })

it.each([
  { listed: ['stations', 'series'], opens: 'stations' },
  { listed: ['series'],             opens: 'series'   }
])('opens a section on the first page its sidebar lists after the overview', ({ listed, opens }) => {
  expect(routes.openerOf(sidebarOf(...listed), 'data'))
    .toStrictEqual({ link: `/data/${opens}`, title: TITLES[opens] })
})

it('opens a section holding its overview alone on that overview, under the title its sidebar gives it', () => {
  const overview = { ...routes.OVERVIEW, text: 'The Visual Identity' }
  expect(routes.openerOf(groupOf([overview]), 'identity'))
    .toStrictEqual({ link: '/identity/', title: 'The Visual Identity' })
})

it('stops where a section’s sidebar lists no page at all', () => {
  expect(() => routes.openerOf(groupOf([]), 'identity')).toThrow('the identity sidebar lists no page')
})

it('lists every page a section’s sidebar lists after its overview, in its order', () => {
  expect(routes.pagesOf(sidebarOf('stations', 'series'), 'data')).toStrictEqual([
    { link: '/data/stations', title: TITLES['stations'] },
    { link: '/data/series',   title: TITLES['series']   }
  ])
})

it('lists the overview alone where a section’s sidebar lists no other page', () => {
  expect(routes.pagesOf(sidebarOf(), 'data')).toStrictEqual([{ link: '/data/', title: 'Overview' }])
})

it('stops where a section’s sidebar lists a page with no title', () => {
  expect(() => routes.pagesOf(sidebarOf('unnamed'), 'data')).toThrow('a page with no link or no title')
})

it('reads every page in the order the bar and the sidebars list them, the front page first', () => {
  const order = routes.readingOrder(SIDEBAR)
  expect([order[0], order[1], order.includes('reproduce/sandbox/index.md'), new Set(order).size])
    .toStrictEqual(['index.md', 'background/index.md', true, order.length])
})
