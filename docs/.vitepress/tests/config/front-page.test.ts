import fs   from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { frontPage, withFrontPage } from '../../lib/config/front-page.ts'
import { pagesDir }                 from '../../lib/shared/paths.ts'

interface Linked { link: string, linkText?: string }

const { features, hero, layout } = frontPage() as {
  features : Linked[]
  hero     : { actions: Linked[] }
  layout   : string
}

/** The heading a page opens on, which is the name a card pointing at it carries. */
const titled = (link: string): string =>
  fs.readFileSync(path.join(pagesDir(import.meta.url), `${link}.md`), 'utf8')
    .split('\n')[0]!.replace(/^#\s*/u, '')

describe('withFrontPage', () => {
  it('gives the front page the home layout, keeping what the page itself set', () => {
    const page = withFrontPage({ frontmatter: { title: 'Tidemark' }, relativePath: 'index.md' })
    expect(page?.frontmatter).toMatchObject({ layout: 'home', title: 'Tidemark' })
    expect(layout).toBe('home')
  })

  it('leaves every other page as it was written', () => {
    expect(withFrontPage({ frontmatter: {}, relativePath: 'sources/index.md' })).toBeUndefined()
  })
})

describe('the front page', () => {
  // The build checks a link written in Markdown and never one the configuration sets.
  it.each([...hero.actions, ...features])('links $link to a page that exists', ({ link }) => {
    expect(fs.existsSync(path.join(pagesDir(import.meta.url), `${link}.md`))).toBe(true)
  })

  // Renaming a page and leaving the card that opens it is how the two drift apart.
  it.each(features)('names $link by the heading that page opens on', ({ link, linkText }) => {
    expect(linkText).toBe(titled(link))
  })
})
