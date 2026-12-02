import fs   from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { projectFacts }       from '../../../../docs/.vitepress/lib/shared/site/manifest.ts'
import { pagesDir }           from '../../../../docs/.vitepress/lib/shared/site/paths.ts'
import { SECTIONS }           from '../../../../docs/.vitepress/lib/shared/site/registries.ts'
import * as routes            from '../../../../docs/.vitepress/lib/shared/site/routes.ts'
import { README, markdownOf } from '../../common/site/pages.ts'
import { SIDEBAR }            from '../../common/site/sidebar.ts'

const { homepage } = projectFacts(import.meta.url)

it('registers every directory of pages, so none sits outside the navigation', () => {
  const sections = fs.globSync('*/index.md', { cwd: pagesDir(import.meta.url) }).map(file => path.dirname(file))
  expect(SECTIONS.map(({ slug }) => slug).toSorted()).toStrictEqual(sections.toSorted())
})

it.each(SECTIONS)('says what $label answers, and what it holds today in a full sentence', section => {
  expect(section.asks).not.toMatch(/[.?]$/u)
  expect(section.today).toBeHouseSentence()
})

it.each(SECTIONS)('names $label with one word, the name of the folder its pages sit in', section => {
  expect(section.label).toMatch(/^[A-Z][a-z]+$/u)
  expect(section.label.toLowerCase()).toBe(section.slug)
})

it.each(SECTIONS)('titles the $slug overview with the name $label, which the navigation shows', section => {
  expect(markdownOf(`${section.slug}/index.md`)).toMatch(new RegExp(`^# ${section.label}$`, 'mu'))
})

/**
 * Every page the sidebar holds, each section's overview first, as its link and
 * the title the navigation shows.
 */
const LISTED = SECTIONS.flatMap(({ label, slug }) =>
  routes.pagesOf(SIDEBAR, slug).toSpliced(0, 0, { link: routes.sectionRoute(slug), title: label }))

it.each([
  { link: '/background/network', pane: 'understand' },
  { link: '/data/', pane: 'check' },
  { link: '/reproduce/clone', pane: 'run' }
])('opens $link from the $pane pane of Where to Start, and names it by its title in the bullet beneath', ({ link, pane }) => {
  const { title } = LISTED.find(page => page.link === link)!
  const address   = new URL(link, homepage).href
  expect([README.includes(`<a href="${address}"><img src="../docs/assets/start/${pane}.svg"`),
    README.includes(`- **[${title.replaceAll('’', "'")}](${address})** `)]).toStrictEqual([true, true])
})
