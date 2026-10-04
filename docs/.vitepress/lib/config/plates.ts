import fs   from 'node:fs'
import path from 'node:path'

import type { DefaultTheme, MarkdownRenderer } from 'vitepress'

import { markdownRules }              from '../markdown/rules.ts'
import * as plate                     from '../shared/front/plate/schemas.ts'
import { SECTIONS, type SectionSlug } from '../shared/site/registries.ts'
import * as routes                    from '../shared/site/routes.ts'
import { ParsedPage }                 from './reading.ts'
import { rendering }                  from './rendering.ts'
import { virtualModules }             from './virtual.ts'

type Plates = Readonly<Record<SectionSlug, plate.SectionPlate>>

/**
 * The module every section's plate is loaded through, and the one each
 * section's own plate sits in under its slug.
 */
const PLATES_ID = 'virtual:tidemark-plates'

/**
 * One section's plate, read from its pages, where each page is named with the
 * minutes it takes to read.
 */
function plateOf(
  md      : MarkdownRenderer,
  reading : plate.Reading,
  sidebar : DefaultTheme.SidebarMulti,
  slug    : SectionSlug,
  srcDir  : string
): plate.SectionPlate {
  const parse = (file: string): ParsedPage =>
    new ParsedPage(md, fs.readFileSync(path.join(srcDir, file), 'utf8'), file)
  const read = routes.pagesOf(sidebar, slug)
    .map(({ link, title }) => ({ link, parsed: parse(`${link.slice(1)}.md`), title }))
  const named = ({ link, parsed, title }: (typeof read)[number]): plate.SectionPage =>
    ({ link, minutes: parsed.minutes(reading.rate), title })
  const plated              = plate.PLATES[slug]
  const [opener, ...others] = read
  const held                = read.find(page => page.link === routes.pageRoute(slug, plated.page))
  if (!held) throw new Error(`the ${slug} sidebar lists no page named ${plated.page}`)
  return {
    held   : { blocks: held.parsed.blocks(plated, reading.line), page: named(held) },
    lines  : opener!.parsed.lines(reading.budget),
    opener : named(opener!),
    others : others.map(named)
  }
}

/**
 * Reads every section's plate from the site's own pages, through a renderer
 * built with every rule the site adds, so each page's headings carry the
 * anchors the site gives them and each drawing stands where the site places it.
 *
 * Args:
 *   sidebar : The sidebar the configuration builds from each page's heading.
 *   srcDir  : The folder the site's pages sit in.
 *   reading : How a page's length and its first lines are read.
 */
export const buildPlates = (
  sidebar : DefaultTheme.SidebarMulti,
  srcDir  : string,
  reading : plate.Reading = plate.READING
): Promise<Plates> => rendering(srcDir, md => Object.fromEntries(SECTIONS.map(({ slug }) =>
  [slug, plateOf(md, reading, sidebar, slug, srcDir)])) as Plates, { config: markdownRules })

/**
 * Serves every section's plate as a module of its own, beside one module
 * holding a loader for each, so the page loads a section's plate only once a
 * reader reaches that section.
 *
 * Args:
 *   plates: Every section's plate, as `buildPlates` reads them.
 */
export const plateModules = (plates: Plates) => virtualModules({
  [PLATES_ID]: () => `export default {${SECTIONS.map(({ slug }) =>
    `${JSON.stringify(slug)}: () => import(${JSON.stringify(`${PLATES_ID}/${slug}`)})`).join(', ')}}`,
  ...Object.fromEntries(Object.entries(plates).map(([slug, one]) =>
    [`${PLATES_ID}/${slug}`, () => `export default ${JSON.stringify(one)}`]))
}, 'tidemark-plates')
