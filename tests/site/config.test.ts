import path from 'node:path'

import type { HeadConfig, PageData, SiteData, TransformContext, TransformPageContext } from 'vitepress'
import { notFoundPageData }         from 'vitepress/dist/client/shared.js'
import { afterAll, describe, expect, it, vi } from 'vitest'

import config                    from '../../docs/.vitepress/config.ts'
import { buildNav }              from '../../docs/.vitepress/lib/config/navigation.ts'
import { LIFTED, SANDBOX_ROUTE } from '../../docs/.vitepress/lib/shared/sandbox/cabinet.ts'
import { PAGES_DIR, SITE_TITLE } from '../../docs/.vitepress/lib/shared/site/constants.ts'
import { projectFacts }          from '../../docs/.vitepress/lib/shared/site/manifest.ts'
import { docsDir }               from '../../docs/.vitepress/lib/shared/site/paths.ts'

vi.hoisted(() => vi.resetModules())
vi.mock(import('../../docs/.vitepress/lib/config/visuals.ts'), async original => ({
  ...await original(),
  replayable: () => [{ bytes: 5.3e9, published: '2026-11-14T21:38:44Z', tag: '1.3.0' }]
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('../../docs/.vitepress/lib/config/visuals.ts')
  vi.resetModules()
})

const { base, description, homepage } = projectFacts(import.meta.url)
const SITE                            = { lang: 'en-US', title: SITE_TITLE } as SiteData

/**
 * A page as VitePress reads it from Markdown carrying no frontmatter, before
 * the configuration adds to it.
 */
const pageAt = (relativePath: string, title = 'T'): PageData =>
  ({ description: '', frontmatter: {}, relativePath, title }) as PageData

/**
 * The description VitePress writes into a page's meta description, the page's
 * own or else the site's, beside the head the configuration writes for it, once
 * the configuration has added to every page but the one met at a missing
 * address, which VitePress builds without it.
 */
async function rendered(page: PageData): Promise<{ head: HeadConfig[], meta: string }> {
  const added = page.isNotFound ? {} : await config.transformPageData?.(page, {} as TransformPageContext)
  const data  = { ...page, ...added }
  const meta  = data.description || description
  const head  = await config.transformHead?.({
    assets      : [],
    content     : '',
    description : meta,
    pageData    : data,
    siteData    : SITE
  } as unknown as TransformContext)
  return { head: head ?? [], meta }
}

describe('the site configuration', () => {
  it('takes its address and its description from the manifest rather than restating them', () => {
    expect(config).toMatchObject({ base, description, sitemap: { hostname: homepage } })
  })

  it('reads the pages from their own directory and the public files from beside it', () => {
    expect(config.srcDir).toBe(PAGES_DIR)
    expect(config.vite?.publicDir).toBe(path.join(docsDir(import.meta.url), 'public'))
  })

  it('lays the front page out as the home page', async () => {
    const page = await config.transformPageData?.(pageAt('index.md'), {} as TransformPageContext)
    expect(page?.frontmatter).toMatchObject({ layout: 'home' })
  })

  it('layers the utilities over every other sheet, serves the generated sheets as modules, builds '
   + 'the components written as TSX, and serves the cards and the replay the build writes in dev', () => {
    expect(config.vite?.plugins?.flat().map(plugin => (plugin as { name: string }).name)).toStrictEqual([
      '@tailwindcss/vite:scan',
      '@tailwindcss/vite:generate:serve',
      '@tailwindcss/vite:generate:build',
      'tidemark-legacy-layer',
      'tidemark-stylesheets',
      'vite:vue-jsx',
      'tidemark-formulas', 'tidemark-deferred', 'tidemark-bundled',
      'tidemark-placed',
      'tidemark-weighing',
      'tidemark-serving'
    ])
  })

  it('links every registered section from the navigation bar', () => {
    expect(config.themeConfig?.nav).toStrictEqual(buildNav())
  })
})

describe('a page’s head', () => {
  it('writes a page’s preview tags into its head beside the faces it preloads', async () => {
    const { head } = await rendered(pageAt('index.md'))
    expect(head).toContainEqual(['meta', { content: SITE_TITLE, property: 'og:site_name' }])
  })

  it('names the card a visual’s own page carries at its own address, titled by the visual', async () => {
    const lifted   = { ...pageAt('reproduce/sandbox/ring.md'), filePath: SANDBOX_ROUTE, params: { [LIFTED]: 'ring' } }
    const { head } = await rendered(lifted)
    const tags     = Object.fromEntries(head.filter(([tag]) => tag === 'meta').map(([, attributes]) => [attributes['property'], attributes['content']]))
    expect([tags['og:image'], tags['og:url'], tags['og:image:alt']!.startsWith(tags['og:title']!)])
      .toStrictEqual([new URL('reproduce/sandbox/ring.png', homepage).href, new URL('reproduce/sandbox/ring', homepage).href, true])
    expect(tags['og:title']).not.toBe('T')
  })

  it.each([pageAt('index.md'), pageAt('data/index.md'), pageAt('data/stations.md'), notFoundPageData])(
    'describes $relativePath alike in its meta description and its og:description', async page => {
      const { head, meta } = await rendered(page)
      expect(head).toContainEqual(['meta', { content: meta, property: 'og:description' }])
    })
})
