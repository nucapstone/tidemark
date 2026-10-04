import path from 'node:path'

import type { PageData, TransformPageContext } from 'vitepress'
import { describe, expect, it }                from 'vitest'

import config           from '../../config.ts'
import { buildNav }     from '../../lib/config/navigation.ts'
import { PAGES_DIR }    from '../../lib/shared/site/constants.ts'
import { projectFacts } from '../../lib/shared/site/manifest.ts'
import { docsDir }      from '../../lib/shared/site/paths.ts'

const { base, description, homepage } = projectFacts(import.meta.url)

describe('the site configuration', () => {
  it('takes its address and its description from the manifest rather than restating them', () => {
    expect(config).toMatchObject({ base, description, sitemap: { hostname: homepage } })
  })

  it('reads the pages from their own directory and the public files from beside it', () => {
    expect(config.srcDir).toBe(PAGES_DIR)
    expect(config.vite?.publicDir).toBe(path.join(docsDir(import.meta.url), 'public'))
  })

  it('lays the front page out as the home page', async () => {
    const page = await config.transformPageData?.(
      { frontmatter: {}, relativePath: 'index.md' } as PageData,
      {} as TransformPageContext
    )
    expect(page?.frontmatter).toMatchObject({ layout: 'home' })
  })

  it('serves the generated stylesheets and each section’s plate as modules no file stands behind', () => {
    expect(config.vite?.plugins?.map(plugin => (plugin as { name: string }).name))
      .toStrictEqual(['tidemark-stylesheets', 'tidemark-plates'])
  })

  it('links every registered section from the navigation bar', () => {
    expect(config.themeConfig?.nav).toStrictEqual(buildNav())
  })
})
