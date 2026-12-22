import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { pageTitle } from '../shared/site/content-page.ts'

/** The link tooltip that asks for the linked page's own heading as the link's words. */
const TITLED = 'titled'

/**
 * Words a link written `[fallback](page.md "titled")` with the first heading of
 * `page.md`, so a page is renamed by editing that heading alone. A renderer that
 * reads the source directly keeps the written words.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function titleMark(md: MarkdownRenderer): void {
  md.core.ruler.push('tidemark-titled', state => {
    const source = state.env.path as string | undefined
    if (!source) return true
    for (const { children } of state.tokens) {
      if (!children) continue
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
    }
    return true
  })
}
