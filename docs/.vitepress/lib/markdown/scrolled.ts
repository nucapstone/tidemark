import type { MarkdownRenderer } from 'vitepress'

export const SCROLLED_MARK = 'tm-scrolled'

/**
 * Sets each table a page writes inside a block of its own, which scrolls
 * sideways where the table's columns run wider than the text column, so the
 * table itself can span the column and never carry the page sideways. The
 * rule wraps whatever the renderer already writes for the table's opening and
 * closing tags, keeping the `tabindex` VitePress sets on the table.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function scrolledMark(md: MarkdownRenderer): void {
  const { table_close: closes, table_open: opens } = md.renderer.rules
  const written = (rule: typeof opens): NonNullable<typeof opens> =>
    rule ?? ((tokens, index, options, _env, self) => self.renderToken(tokens, index, options))

  md.renderer.rules.table_open  = (...args) => `<div class="${SCROLLED_MARK}">${written(opens)(...args)}`
  md.renderer.rules.table_close = (...args) => `${written(closes)(...args)}</div>`
}
