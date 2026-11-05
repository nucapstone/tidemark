import fs   from 'node:fs'
import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { requireString } from './require-string.ts'
import { addressOf }     from './routes.ts'

export interface ContentPage {
  slug  : string
  title : string
}

/**
 * The inline tokens VitePress reads a page's title out of.
 */
const TITLED = new Set(['code_inline', 'emoji', 'text'])

/**
 * Returns the words of the first first-level heading in the parsed document the
 * way VitePress titles the page, which leaves out a `# ` inside frontmatter, a
 * fenced block, or an HTML comment, and any markup the heading carries.
 */
const markdownH1 = (content: string, md: MarkdownRenderer): string | undefined => {
  const tokens = md.parse(content, {})
  const opened = tokens.findIndex(token => token.type === 'heading_open' && token.tag === 'h1')

  return opened === -1 ? undefined : tokens[opened + 1]?.children
    ?.filter(child => TITLED.has(child.type) && !child.meta?.isPermalinkSymbol)
    .map(child => child.content)
    .join('')
    .trim()
}

/**
 * Reads the title VitePress gives the page at `file`, its first first-level
 * heading, and throws where the page carries none.
 */
export function pageTitle(file: string, md: MarkdownRenderer): string {
  return requireString(
    markdownH1(fs.readFileSync(file, 'utf8'), md),
    `${file} carries no first-level heading to name it by`
  )
}

/**
 * Lists one section's pages, each titled by its own first heading, ordered by
 * the slugs `leading` names and then by name, where a page whose folder holds
 * pages of its own is that folder's index, under the folder's slug.
 *
 * Args:
 *   directory : The folder the section's pages sit in.
 *   md        : The renderer each page's heading is read through.
 *   leading   : The slugs that lead the section, in the order a reader meets
 *     them. A page these do not name follows them, ordered by its own name.
 */
export function contentPages(
  directory : string,
  md        : MarkdownRenderer,
  leading   : readonly string[] = []
): ContentPage[] {
  const ranked = (slug: string): number => {
    const found = leading.indexOf(slug)
    return found === -1 ? leading.length : found
  }

  return fs.globSync(['*.md', '*/index.md'], { cwd: directory, exclude: ['index.md'] })
    .toSorted()
    .map(file => ({ slug: addressOf(file), title: pageTitle(path.join(directory, file), md) }))
    .toSorted((one, other) => ranked(one.slug) - ranked(other.slug))
}
