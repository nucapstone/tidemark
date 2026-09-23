import { describe, expect, it } from 'vitest'

import { frontPage, withFrontPage }    from '../../lib/config/front-page.ts'
import { FRONT_KEY, type Front }       from '../../lib/shared/content-schemas.ts'
import { projectFacts }                from '../../lib/shared/manifest.ts'
import { sectionPage }                 from '../../lib/shared/routes.ts'
import { test }                        from '../common/checkout.ts'
import { PAGES, markdownOf, pageFile } from '../common/pages.ts'
import { renderer }                    from '../common/renderer.ts'

interface Linked { link: string }

const front                          = frontPage(import.meta.url)
const { hero, layout }               = front as { hero: { actions: Linked[] }, layout: string }
const { address, authors, setup } = front[FRONT_KEY] as Front

const added = (relativePath: string, frontmatter: Record<string, unknown> = {}) =>
  withFrontPage({ frontmatter, relativePath }, import.meta.url)

describe('withFrontPage', () => {
  it('gives the front page the home layout, keeping what the page itself set', () => {
    const page = added('index.md', { title: 'Tidemark' })
    expect(page?.frontmatter).toMatchObject({ layout: 'home', title: 'Tidemark' })
    expect(layout).toBe('home')
  })

  it('leaves every other page as it was written', () => {
    expect(added('sources/index.md')).toBeUndefined()
  })
})

describe('the front page', () => {
  // The build checks a link written in Markdown and never one the configuration sets.
  it.each(hero.actions)('links $link to a page that exists', ({ link }) => {
    expect(PAGES).toContain(pageFile(link))
  })

  it('carries no cards of its own, so the strip’s key runs straight into the reading order', () => {
    expect(front).not.toHaveProperty('features')
  })
})

describe('what the front page’s sections read from the repository', () => {
  const facts = projectFacts(import.meta.url)

  it('names the authors the manifest names, in its order', () => {
    expect(authors).toStrictEqual(facts.authors)
  })

  it('stamps the address the site publishes at, without its scheme or its closing slash', () => {
    expect(address).toBe(new URL(facts.homepage).host)
    expect(address).not.toMatch(/[:/]/u)
  })

  it('opens the Reproduce section on the first fenced block its setup page gives', async () => {
    const tokens = (await renderer()).parse(markdownOf(sectionPage('reproduce', 'clone')), {})
    const fenced = tokens.find(token => token.type === 'fence')!
    expect(setup).toStrictEqual({ lang: fenced.info.trim(), lines: fenced.content.trimEnd().split('\n') })
  })

  test('stops where a setup page gives no commands to open on', ({ checkout }) => {
    const { metaUrl } = checkout({
      'docs/pages/reproduce/clone.md' : '# From a Fresh Clone\n\nNo commands here.\n',
      'pyproject.toml'                : '[project]\nauthors = [{ name = "A" }]\ndescription = "d"\n'
                                      + '[project.urls]\nHomepage = "https://example.org/"\n'
    })
    expect(() => frontPage(metaUrl)).toThrow('carries no fenced block')
  })
})
