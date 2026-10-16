import fs   from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { pagesDir, repoRoot } from '../../../lib/shared/site/paths.ts'
import { SECTIONS }           from '../../../lib/shared/site/registries.ts'
import { markdownOf }         from '../../common/pages.ts'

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

/**
 * Whether a section's folder holds a page beside its overview, rather than the
 * overview alone.
 */
const paged = (slug: string): boolean =>
  fs.globSync('*.md', { cwd: path.join(pagesDir(import.meta.url), slug), exclude: ['index.md'] }).length > 0

it.each(SECTIONS.filter(({ slug }) => paged(slug)))(
  'titles the $slug overview with the name $label, which the navigation shows',
  section => {
    expect(markdownOf(`${section.slug}/index.md`)).toMatch(new RegExp(`^# ${section.label}$`, 'mu'))
  }
)

it.each(SECTIONS.filter(({ slug }) => !paged(slug)))(
  'titles the one page of $slug with a name holding the word $label, which the sidebar lists',
  section => {
    expect(markdownOf(`${section.slug}/index.md`)).toMatch(new RegExp(`^# .*\\b${section.label}\\b`, 'mu'))
  }
)

// The README restates each section's name and question, so it reads the site's own words.
it.each(SECTIONS)('lists $label in the README beside the question it answers', section => {
  const readme = fs.readFileSync(path.join(repoRoot(import.meta.url), '.github/README.md'), 'utf8')
  expect(readme).toContain(`**[${section.label}](https://tidemark.fyi/${section.slug}/)** | *${section.asks.replaceAll('’', "'")}* |`)
})
