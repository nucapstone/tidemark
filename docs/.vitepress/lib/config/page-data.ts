import type { DefaultTheme, PageData } from 'vitepress'

import type { Plates }                        from '../shared/front/plate/schemas.ts'
import type { Visual }                        from '../shared/sandbox/schemas.ts'
import type { Cloned }                        from '../shared/site/content-schemas.ts'
import { clonedOf, withClone }                from './clone.ts'
import { withFrontPage }                      from './front-page.ts'
import { withClosing }                        from './openings.ts'
import { buildPlates }                        from './plates.ts'
import { sectionDescriptions }                from './reading.ts'
import { placedModule, placedOf, withLifted } from './sandbox.ts'

type Page = Pick<PageData, 'filePath' | 'frontmatter' | 'params' | 'relativePath'>

/**
 * Everything the configuration adds to one page as VitePress renders it, so a
 * page carries no framework option of its own. The front page takes a layout,
 * the Data overview takes what its figure of a fresh clone reads, and
 * the rest may take a closing drawing, no page taking two of them. A page given
 * a description takes it in place of the site's, which VitePress then writes
 * into the page's head.
 *
 * Args:
 *   page        : The page VitePress is about to render.
 *   metaUrl     : Where the configuration sits, from which the front page reads
 *     the repository.
 *   plates      : Each section's plate, which the front page shows.
 *   cloned      : The commands the figure of a fresh clone shows.
 *   description : The page's own description, where it takes one.
 */
export function withPageData(
  page         : Page,
  metaUrl      : string,
  plates       : Plates,
  cloned       : Cloned,
  description? : string
): Partial<PageData> | undefined {
  const added = withFrontPage(page, metaUrl, plates) ?? withClone(page, cloned) ?? withClosing(page)
  return description === undefined ? added : { ...added, description }
}

/**
 * The transform the configuration hands VitePress, beside the plugin serving
 * what it adds to each page holding a visual the sandbox's cabinet draws,
 * with each section's plate, which the front page shows, read once, the
 * commands the figure of a fresh clone shows rendered once, as the site
 * renders a code block, and the description of every page in a section read
 * once.
 *
 * Args:
 *   metaUrl : Where the configuration sits.
 *   srcDir  : The folder the site's pages sit in.
 *   sidebar : The sidebar the configuration builds from each page's heading.
 *   visuals : Every visual the site places, which the sandbox's cabinet draws
 *     those reading data of.
 */
export async function pageData(
  metaUrl : string,
  srcDir  : string,
  sidebar : DefaultTheme.SidebarMulti,
  visuals : readonly Visual[]
): Promise<{ placed: ReturnType<typeof placedModule>, transform: (page: Page) => Partial<PageData> | undefined }> {
  const plates       = await buildPlates(sidebar, srcDir)
  const cloned       = await clonedOf(metaUrl, srcDir)
  const descriptions = await sectionDescriptions(sidebar, srcDir)
  const adding       = (page: Page): Partial<PageData> | undefined =>
    withPageData(page, metaUrl, plates, cloned, descriptions.get(page.relativePath))
  return { placed: placedModule(placedOf(adding, visuals)), transform: page => withLifted(page, adding, visuals, sidebar) }
}
