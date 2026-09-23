import { expect, it } from 'vitest'

import * as routes from '../../lib/shared/routes.ts'

it('closes a section route on a slash, which VitePress keys a sidebar by', () => {
  expect(routes.sectionRoute('sources')).toBe('/sources/')
})

it('reaches a page under its section, as a link on the site writes it', () => {
  expect(routes.pageRoute('sources', 'stations')).toBe('/sources/stations')
})

it('names a page’s file the way VitePress gives a page its relative path, with no leading slash', () => {
  expect(routes.sectionPage('sources', 'stations')).toBe('sources/stations.md')
})
