import { describe, expect, it } from 'vitest'

import { frontPage, setupBlock, withFrontPage } from '../../lib/config/front-page.ts'
import { FRONT_KEY, type Front }                from '../../lib/shared/site/content-schemas.ts'
import { projectFacts }                         from '../../lib/shared/site/manifest.ts'
import { pagesDir }                             from '../../lib/shared/site/paths.ts'
import { sectionPage }                          from '../../lib/shared/site/routes.ts'
import { test }                                 from '../common/checkout.ts'
import { setup as block }                       from '../common/front.ts'
import { markdownOf }                           from '../common/pages.ts'
import { renderer }                             from '../common/renderer.ts'

interface Linked { link: string }

/**
 * How VitePress opens a code block it renders, meaning the language it names,
 * the copy button its own click handler finds, and the label beside it.
 */
const COPYABLE = /^<div class="language-\w+"><button [^>]*class="copy"><\/button><span class="lang">/u

const front                       = frontPage(import.meta.url, block)
const { hero, layout }            = front as { hero: { actions: Linked[] }, layout: string }
const { address, authors, setup } = front[FRONT_KEY] as Front

const added = (relativePath: string, frontmatter: Record<string, unknown> = {}) =>
  withFrontPage({ frontmatter, relativePath }, import.meta.url, block)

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
    expect(link).toLeadToAPage()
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

  it('opens the Reproduce section on the code block it is handed', () => {
    expect(setup).toBe(block)
  })
})

describe('setupBlock', () => {
  it('renders the setup page’s first fenced block exactly as the site renders that page', async () => {
    const page = sectionPage('reproduce', 'clone')
    const html = await (await renderer()).renderAsync(markdownOf(page), { relativePath: page })
    expect(html).toContain(block)
    expect(block).toMatch(COPYABLE)
    expect(block).toContain('--shiki-light')
  })

  test('stops where a setup page gives no fenced block to open on', async ({ checkout }) => {
    const { metaUrl } = checkout({
      'docs/pages/reproduce/clone.md': '# From a Fresh Clone\n\nNo commands here.\n'
    })
    await expect(setupBlock(pagesDir(metaUrl))).rejects.toThrow('carries no fenced block')
  })

  test('opens on the first top-level code block, passing over one nested in a list', async ({ checkout }) => {
    const { metaUrl } = checkout({
      'docs/pages/reproduce/clone.md': '# From a Fresh Clone\n\n- A step\n\n  ```bash\n  nested\n  ```\n\n'
                                     + '```bash\nstanding\n```\n'
    })
    const html = await setupBlock(pagesDir(metaUrl))
    expect([html.includes('standing'), html.includes('nested')]).toStrictEqual([true, false])
  })
})
