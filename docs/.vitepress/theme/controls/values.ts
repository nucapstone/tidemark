import { type VNode, h } from 'vue'

/**
 * The table a widget stands over, which the page keeps for GitHub's file view
 * and the site's search, folded shut beneath the widget, so a reader without
 * scripts, or one who wants the grid read out, still reaches every value it
 * holds. A widget drawn with no table beneath it sets nothing.
 *
 * Args:
 *   words: The region's own table, as the widget takes it in.
 */
export const everyValue = (words?: () => VNode[]): VNode | null => words
  ? h('details', { class: 'tm-values' }, [
    h('summary', { class: 'tm-caps' }, [ring(), 'Every value as a table']),
    words()
  ])
  : null

/**
 * The ring the summary opens on, holding a plus whose upright folds down into
 * a minus as the table opens, hidden from a screen reader, which reads the
 * fold's own state.
 */
function ring(): VNode {
  return h('span', { 'aria-hidden': 'true', 'class': 'tm-values-ring' }, [
    h('span', { class: 'tm-values-bar' }),
    h('span', { class: 'tm-values-bar tm-values-upright' })
  ])
}
