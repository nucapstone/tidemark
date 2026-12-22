import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { SITE_TITLE } from '../shared/site/constants.ts'
import { pageTitle } from '../shared/site/content-page.ts'
import * as tokens from './tokens.ts'

const MENTION = tokens.bounded(SITE_TITLE)
export const NAME_MARK = 'tm-name'
/** The link tooltip that asks for the linked page's own heading as the link's words. */
const TITLED = 'titled'

/**
 * Paints the project's name wherever a page writes it out in its own prose,
 * which VitePress runs over every page as it renders. The rule mints a real
 * pair of span tokens rather than raw markup, so the renderer escapes the words
 * between them exactly as it escapes the rest of the page.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function nameMark(md: MarkdownRenderer): void {
  tokens.markRuns(md, 'tidemark-name', MENTION, (found, run, { Token }) =>
    tokens.spanned(NAME_MARK, found[1]!, run.level, Token)
  )
}

/**
 * Words a link written `[fallback](page.md "titled")` with the first heading of
 * `page.md`, so a page is renamed by editing that heading alone. A renderer that
 * reads the source directly keeps the written words.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function titleMark(md: MarkdownRenderer): void {
  tokens.onInlines(md, 'tidemark-titled', (children, state) => {
    const source = state.env.path as string | undefined
    if (!source) return children
    for (let index = 0; index < children.length; index++) {
      const link = children[index]!
      if (link.type !== 'link_open' || link.attrGet('title') !== TITLED) continue
      const [page] = link.attrGet('href')!.split('#')
      const words = new state.Token('text', '', 0)
      words.content = pageTitle(path.resolve(path.dirname(source), page!), md)
      const end = children.findIndex((child, at) => at > index && child.type === 'link_close')
      link.attrs = link.attrs!.filter(([name]) => name !== 'title')
      children.splice(index + 1, end - index - 1, words)
    }
    return children
  })
}
