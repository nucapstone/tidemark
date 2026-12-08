import { icons }                from '@iconify-json/simple-icons'
import { describe, expect, it } from 'vitest'

import { frontPage, glyphs, withFrontPage } from '../../../docs/.vitepress/lib/config/front-page.ts'
import { SERVICES }                         from '../../../docs/.vitepress/lib/shared/front/team/schemas.ts'
import { FRONT_KEY, type Front }            from '../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { projectFacts }                     from '../../../docs/.vitepress/lib/shared/site/manifest.ts'
import { plates as read }                   from '../common/front/front.ts'
import * as pages                           from '../common/site/pages.ts'

interface Linked { link: string }

const front                              = frontPage(import.meta.url, read)
const { hero, layout }                   = front as { hero: { actions: Linked[] }, layout: string }
const { address, glyphs: drawn, plates } = front[FRONT_KEY] as Front

const added = (relativePath: string, frontmatter: Record<string, unknown> = {}) =>
  withFrontPage({ frontmatter, relativePath }, import.meta.url, read)

/**
 * The sentence of `markdown` crediting the Coastal Dynamics Lab, as its words
 * with each link's address left out.
 */
const credit = (markdown: string): string | undefined => markdown
  .replaceAll(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
  .split(/(?<=\.)\s+/u)
  .find(sentence => sentence.startsWith('The Coastal Dynamics Lab'))

describe('withFrontPage', () => {
  it('gives the front page the home layout, keeping what the page itself set', () => {
    const page = added('index.md', { title: 'Tidemark' })
    expect(page?.frontmatter).toMatchObject({ layout: 'home', title: 'Tidemark' })
    expect(layout).toBe('home')
  })

  it('leaves every other page as it was written', () => {
    expect(added('data/index.md')).toBeUndefined()
  })
})

describe('the front page', () => {
  // The build checks a link written in Markdown and never one the configuration sets.
  it.each(hero.actions)('links $link to a page that exists', ({ link }) => {
    expect(link).toLeadToAPage()
  })

  it('carries no cards of its own, so the strip’s key runs straight into First Soundings', () => {
    expect(front).not.toHaveProperty('features')
  })

  it('credits the Coastal Dynamics Lab with the network and its water levels as the README does', () => {
    const [page, readme] = [pages.markdownOf('index.md'), pages.README].map(credit)
    expect([page, readme?.includes('publishes the water levels'), readme?.includes('stakeholder')])
      .toStrictEqual([readme, true, false])
  })

  it('shares the README’s name for what SWOT measures, the one the methods pages use', () => {
    const texts = [pages.README, pages.markdownOf('methods/heights.md')]
    expect(texts.map(text => text.includes('sea surface height'))).toStrictEqual([true, true])
  })
})

describe('what the front page’s sections read from the repository', () => {
  const facts = projectFacts(import.meta.url)

  it('stamps the address the site publishes at, without its scheme or its closing slash', () => {
    expect(address).toBe(new URL(facts.homepage).host)
    expect(address).not.toMatch(/[:/]/u)
  })

  it('carries the plate of each section it is handed', () => {
    expect(plates).toBe(read)
  })

  it.each(SERVICES)('carries the %s glyph as the installed icon set files it, on its box', service => {
    expect(drawn[service])
      .toStrictEqual({ body: icons.icons[service]!.body, height: icons.height, width: icons.width })
  })

  it.each([
    { set: { ...icons, icons: { github: icons.icons.github! } }, lacking: 'a glyph' },
    { set: { ...icons, height: undefined },                     lacking: 'a height' },
    { set: { ...icons, width: undefined },                      lacking: 'a width'  }
  ])('refuses a set that files $lacking for a service', ({ set }) => {
    expect(() => glyphs(set)).toThrow(/Simple Icons draws no \w+ glyph on a box/u)
  })

  it('carries the box a glyph gives itself over the set’s own', () => {
    const own = { ...icons, icons: { ...icons.icons, github: { ...icons.icons.github!, width: 30 } } }
    expect(glyphs(own).github.width).toBe(30)
  })
})
