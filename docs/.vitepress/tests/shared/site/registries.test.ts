import fs   from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { projectFacts }       from '../../../lib/shared/site/manifest.ts'
import { pagesDir }           from '../../../lib/shared/site/paths.ts'
import { SECTIONS }           from '../../../lib/shared/site/registries.ts'
import * as routes            from '../../../lib/shared/site/routes.ts'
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

// The README restates each section's name and question, so it reads the site's own words.
it.each(SECTIONS)('lists $label in the README beside the question it answers', section => {
  const link = new URL(routes.sectionRoute(section.slug), homepage).href
  expect(README).toContain(`**[${section.label}](${link})** | *${section.asks.replaceAll('’', "'")}* |`)
})

it('lists every page the sidebar holds in the README’s table, each section first, in its order', () => {
  const rows   = [...README.matchAll(/^\| \*\*\[([^\]]+)\]\(([^)]+)\)\*\* \|/gmu)]
  const listed = SECTIONS.flatMap(({ label, slug }) =>
    routes.pagesOf(SIDEBAR, slug).toSpliced(0, 0, { link: routes.sectionRoute(slug), title: label }))
  expect(rows.map(([, title, link]) => [title, link])).toStrictEqual(listed.map(({ link, title }) =>
    [title.replaceAll('’', "'"), new URL(link, homepage).href]))
})
