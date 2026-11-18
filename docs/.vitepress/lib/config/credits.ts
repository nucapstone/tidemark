import type { MarkdownRenderer } from 'vitepress'

import shipped from '../rendered/credits.json' with { type: 'json' }

import type { Kind }             from '../shared/data/credits.ts'
import type { Credit, Credited } from '../shared/site/content-schemas.ts'
import { rendering }             from './rendering.ts'

/**
 * One source as `docs:render` writes it.
 */
type Shipped = (typeof shipped.sources)[number]

/**
 * One source as the Credits set it out, the words of its citation ahead of the
 * link that closes it rendered as the site renders a page's words, beside the
 * address that link opens.
 */
const credit = (md: MarkdownRenderer, { citation, key, kind, short, year }: Shipped): Credit => {
  const words = md.parseInline(citation, {})[0]!.children!
  const at    = words.findIndex(({ type }) => type === 'link_open')
  return {
    citation : md.renderer.renderInline(words.slice(0, at), md.options, {}).trimEnd(),
    key      : key,
    kind     : kind as Kind,
    link     : words[at]!.attrGet('href')!,
    short    : short,
    year     : year
  }
}

/**
 * Renders each source's citation ahead of its link, beside the address the
 * link opens, the kinds, and the short name and year of each source
 * `docs:render` writes from `docs/licenses.toml`, and what each sealed
 * source's badge says Tidemark changed the same way.
 *
 * Args:
 *   srcDir: The folder the site's pages sit in.
 */
export const creditedOf = (srcDir: string): Promise<Credited> => rendering(srcDir, md => ({
  kinds   : shipped.kinds as Kind[],
  seals   : shipped.seals.map(seal => ({ ...seal, changed: md.renderInline(seal.changed) })),
  sources : shipped.sources.map(source => credit(md, source))
}))
