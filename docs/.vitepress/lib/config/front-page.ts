import fs   from 'node:fs'
import path from 'node:path'

import type { PageData } from 'vitepress'

import { PLATES }                 from '../shared/front/plate/schemas.ts'
import { FRONT_KEY, type Front }  from '../shared/site/content-schemas.ts'
import { FRONT_PAGE, TAGLINE }    from '../shared/site/constants.ts'
import { projectFacts }           from '../shared/site/manifest.ts'
import { pageRoute, sectionPage } from '../shared/site/routes.ts'
import { ParsedPage }             from './reading.ts'
import { rendering }              from './rendering.ts'


/**
 * The front page's frontmatter, meaning the default theme's home layout and its
 * hero, and what the page's own sections read from the repository.
 *
 * Args:
 *   metaUrl : Where the configuration sits, from which the manifest is found.
 *   setup   : The setup page's first code block, as `setupBlock` renders it.
 */
export function frontPage(metaUrl: string, setup: string): PageData['frontmatter'] {
  const { authors, homepage } = projectFacts(metaUrl)
  const front: Front          = {
    address : new URL(homepage).host,
    authors : authors,
    setup   : setup
  }

  return {
    [FRONT_KEY] : front,
    layout      : 'home',

    hero: {
      tagline : TAGLINE,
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
 *   setup   : The setup page's first code block, as `setupBlock` renders it.
 */
export function withFrontPage(
  page    : Pick<PageData, 'frontmatter' | 'relativePath'>,
  metaUrl : string,
  setup   : string
): Partial<PageData> | undefined {
  return page.relativePath === FRONT_PAGE
    ? { frontmatter: { ...page.frontmatter, ...frontPage(metaUrl, setup) } }
    : undefined
}

/**
 * Renders the code block the Reproduce plate shows, the setup page's first,
 * exactly as the site renders every code block, with its highlighting, its
 * label, and its copy button, through a renderer `rendering` releases after.
 *
 * Args:
 *   srcDir: The folder the site's pages sit in.
 */
export const setupBlock = (srcDir: string): Promise<string> => rendering(srcDir, md => {
  const page  = sectionPage('reproduce', PLATES.reproduce.page)
  const file  = path.join(srcDir, page)
  const text  = fs.readFileSync(file, 'utf8')
  const fence = new ParsedPage(md, text, page).fences[PLATES.reproduce.fence]
  if (!fence?.map) throw new Error(`${file} carries no fenced block`)
  return md.renderAsync(text.split('\n').slice(...fence.map).join('\n'))
})
