import type { MarkdownRenderer } from 'vitepress'

import { SITE_TITLE } from '../shared/constants.ts'
import * as tokens    from './tokens.ts'

const MENTION          = tokens.bounded(SITE_TITLE)
export const NAME_MARK = 'tm-name'

/**
 * Paints the project's name wherever a page writes it out in its own prose,
 * which VitePress runs over every page as it renders. The rule mints a real
 * pair of span tokens rather than raw markup, so the renderer escapes the
 * words between them exactly as it escapes the rest of the page.
 *
 * Args:
 *   md : The renderer VitePress builds for the site.
 */
export function nameMark(md: MarkdownRenderer): void {
  tokens.markRuns(md, 'tidemark-name', MENTION, (found, run, { Token }) => [
    Object.assign(new Token('span_open', 'span', 1), { attrs: [['class', NAME_MARK]], level: run.level }),
    Object.assign(new Token('text', '', 0), { content: found[1]!, level: run.level + 1 }),
    Object.assign(new Token('span_close', 'span', -1), { level: run.level })
  ])
}
