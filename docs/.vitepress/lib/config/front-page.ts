import { icons }         from '@iconify-json/simple-icons'
import type { PageData } from 'vitepress'

import type { Plates }               from '../shared/front/plate/schemas.ts'
import * as schemas                  from '../shared/front/team/schemas.ts'
import { FRONT_KEY, type Front }     from '../shared/site/content-schemas.ts'
import { FRONT_PAGE, HOME, TAGLINE } from '../shared/site/constants.ts'
import { projectFacts }              from '../shared/site/manifest.ts'
import { pageRoute }                 from '../shared/site/routes.ts'

/**
 * The front page's frontmatter, meaning the default theme's home layout and its
 * hero, and what the page's own sections read from the repository.
 *
 * Args:
 *   metaUrl : Where the configuration sits, from which the manifest is found.
 *   plates  : Each section's plate, as `buildPlates` reads them.
 */
export function frontPage(metaUrl: string, plates: Plates): PageData['frontmatter'] {
  const front: Front = {
    address : projectFacts(metaUrl).host,
    glyphs  : glyphs(),
    plates  : plates
  }

  return {
    [FRONT_KEY] : front,
    layout      : HOME,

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
 * Reads each service's glyph as the installed Simple Icons set files it, on
 * the box the set gives the glyph or, where the glyph gives none, the set's
 * own, for a teammate's marks on the front page's team. Simple Icons publishes
 * each glyph under CC0 1.0, as the set's `info.json` records.
 *
 * Args:
 *   set: The icon set the glyphs come from.
 *
 * Raises:
 *   Error: Where the set files no glyph for a service, or no box for one.
 */
export function glyphs(set: typeof icons = icons): schemas.Glyphs {
  return Object.fromEntries(schemas.SERVICES.map(service => {
    const icon                                       = set.icons[service]
    const { height = set.height, width = set.width } = icon ?? {}
    if (!icon || !height || !width) throw new Error(`Simple Icons draws no ${service} glyph on a box`)
    return [service, { body: icon.body, height, width }]
  })) as schemas.Glyphs
}

/**
 * Gives the front page its layout, its hero, and what its sections read, and
 * leaves every other page as it was written.
 *
 * Args:
 *   page    : The page VitePress is about to render.
 *   metaUrl : Where the configuration sits.
 *   plates  : Each section's plate, as `buildPlates` reads them.
 */
export function withFrontPage(
  page    : Pick<PageData, 'frontmatter' | 'relativePath'>,
  metaUrl : string,
  plates  : Plates
): Partial<PageData> | undefined {
  return page.relativePath === FRONT_PAGE
    ? { frontmatter: { ...page.frontmatter, ...frontPage(metaUrl, plates) } }
    : undefined
}
