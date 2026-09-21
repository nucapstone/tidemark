import fs   from 'node:fs'
import path from 'node:path'

import { createMarkdownRenderer } from 'vitepress'
import { describe, expect, it }   from 'vitest'

import { markdownRules } from '../../lib/markdown/rules.ts'
import { PLATE_MARK }    from '../../lib/shared/paint.ts'
import { pagesDir }      from '../../lib/shared/paths.ts'

const pages = pagesDir(import.meta.url)

/** The renderer VitePress builds for the site, carrying every rule the site adds to it. */
const site = await createMarkdownRenderer(pages, { config: markdownRules })

/** One of the site's own pages, rendered the way the build renders it. */
const rendered = (page: string): string =>
  site.render(fs.readFileSync(path.join(pages, page), 'utf8'), { relativePath: page })

describe('the rules the site adds, against a page the site ships', () => {
  it('sets the drawing inside the page rather than loading it as an image', () => {
    const html = rendered('related-work/gauge.md')
    expect(html).toContain(`class="${PLATE_MARK} tr`)
    expect(html).not.toMatch(/<img[^>]*figures/u)
  })
})
