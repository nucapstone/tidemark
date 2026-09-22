import fs   from 'node:fs'
import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { requireString } from './require-string.ts'

export interface ContentPage {
  slug  : string
  title : string
}

/**
 * Lists one section's pages, each titled by its own first heading, ordered by
 * the slugs `leading` names and then by name.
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

  return fs
    .readdirSync(directory)
    .filter(isContentPage)
    .toSorted()
    .map(file => ({
      slug  : path.basename(file, '.md'),
      title : pageTitle(path.join(directory, file), md)
    }))
    .toSorted((one, other) => ranked(one.slug) - ranked(other.slug))
}

const isContentPage = (name: string): boolean =>
  name.endsWith('.md') && name !== 'index.md'

/**
 * The text of a page's own first-level heading, read off the parsed document
 * rather than off its lines, so a `# ` written inside frontmatter, a fenced
 * block, or an HTML comment is not mistaken for the heading.
 */
const markdownH1 = (content: string, md: MarkdownRenderer): string | undefined => {
  const tokens = md.parse(content, {})
  const opened = tokens.findIndex(token => token.type === 'heading_open' && token.tag === 'h1')

  return opened === -1 ? undefined : tokens[opened + 1]?.content
}

function pageTitle(file: string, md: MarkdownRenderer): string {
  return requireString(
    markdownH1(fs.readFileSync(file, 'utf8'), md),
    `${file} carries no first-level heading to name it by`
  )
}
