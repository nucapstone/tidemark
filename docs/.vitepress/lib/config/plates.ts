import type { DefaultTheme } from 'vitepress'

import * as plateSchemas from '../shared/front/plate/schemas.ts'
import * as routes       from '../shared/site/routes.ts'
import { ParsedPage }    from './reading.ts'
import { rendering }     from './rendering.ts'

/**
 * Reads the plate of every section First Soundings stands on its staff from
 * the site's own pages, meaning the page each section opens on and its other
 * pages, each named with the minutes it takes to read, as the site's renderer
 * counts their words.
 *
 * Args:
 *   sidebar : The sidebar the configuration builds from each page's heading.
 *   srcDir  : The folder the site's pages sit in.
 *   reading : How a page's length is read.
 */
export const buildPlates = (
  sidebar : DefaultTheme.SidebarMulti,
  srcDir  : string,
  reading : plateSchemas.Reading = plateSchemas.READING
): Promise<plateSchemas.Plates> => rendering(srcDir, md => {
  const named = ({ link, title }: routes.Listed): plateSchemas.SectionPage =>
    ({ link, minutes: ParsedPage.read(md, srcDir, routes.fileOf(link)).minutes(reading), title })
  const plateOf = (slug: plateSchemas.SoundedSlug): plateSchemas.SectionPlate => {
    const [opener, ...others] = routes.pagesOf(sidebar, slug).map(named)
    return { opener: opener!, others }
  }
  return Object.fromEntries(plateSchemas.SOUNDED.map(slug => [slug, plateOf(slug)])) as plateSchemas.Plates
})
