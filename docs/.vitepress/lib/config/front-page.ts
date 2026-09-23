import fs   from 'node:fs'
import path from 'node:path'

import type { PageData } from 'vitepress'

import { FRONT_KEY, type Fence, type Front } from '../shared/content-schemas.ts'
import { FRONT_PAGE }             from '../shared/constants.ts'
import { projectFacts }           from '../shared/manifest.ts'
import { pagesDir }               from '../shared/paths.ts'
import { requireString }          from '../shared/require-string.ts'
import { pageRoute, sectionPage } from '../shared/routes.ts'

/**
 * The first fenced block a page carries, which is where a setup page states
 * its first commands.
 */
const FENCED = /^```(\w*)\n(.*?)^```/msu

/**
 * Reads the first fenced block a page gives, in the language its fence names
 * and one command per line.
 */
function fenceIn(file: string): Fence {
  const [, lang = '', fenced] = FENCED.exec(fs.readFileSync(file, 'utf8')) ?? []
  return { lang, lines: requireString(fenced, `${file} carries no fenced block`).split('\n').filter(Boolean) }
}

/**
 * The front page's frontmatter, meaning the default theme's home layout and its
 * hero, and what the page's own sections read from the repository.
 *
 * Args:
 *   metaUrl: Where the configuration sits, from which the manifest and the
 *     pages are found.
 */
export function frontPage(metaUrl: string): PageData['frontmatter'] {
  const { authors, homepage } = projectFacts(metaUrl)
  const front: Front          = {
    address  : new URL(homepage).host,
    authors  : authors,
    setup    : fenceIn(path.join(pagesDir(metaUrl), sectionPage('reproduce', 'clone')))
  }

  return {
    [FRONT_KEY] : front,
    layout      : 'home',

    hero: {
      tagline : 'Satellite altimetry against Maine’s tide gauges.',
      actions : [
        { link: pageRoute('background', 'network'), text: 'Read the Background', theme: 'brand' },
        { link: pageRoute('reproduce', 'clone'),    text: 'Reproduce the Work',  theme: 'alt'   }
      ]
    }
  }
}

/**
 * Gives the front page its layout, its hero, and what its sections read, and
 * leaves every other page as it was written.
 *
 * Args:
 *   page    : The page VitePress is about to render.
 *   metaUrl : Where the configuration sits.
 */
export function withFrontPage(
  page    : Pick<PageData, 'frontmatter' | 'relativePath'>,
  metaUrl : string
): Partial<PageData> | undefined {
  return page.relativePath === FRONT_PAGE
    ? { frontmatter: { ...page.frontmatter, ...frontPage(metaUrl) } }
    : undefined
}
