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
    h('summary', { class: 'tm-caps' }, 'Every value as a table'),
    words()
  ])
  : null
