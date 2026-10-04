import { type VNode, h } from 'vue'

/**
 * One mark a chart's key names, meaning the mark as the chart draws it and the
 * words naming it, beside the class giving both their hue, or the color the
 * mark takes where no class gives one and the color its words take where they
 * read in another, and anything the name shows in place of its words once it
 * is reached for, the words kept for a screen reader.
 */
export interface Named {
  mark   : VNode
  name   : string
  hue?   : string
  ink?   : string
  shows? : VNode
  word?  : string
}

/**
 * The glyph of a mark a chart draws from markup, at the size a key sets it.
 */
export const drawn = (markup: string): VNode => h('span', { class: 'tm-mark-key-mark', innerHTML: markup })

/**
 * A chart's key, a column of marks in a corner of the drawing, each holding its
 * name back until a reader reaches for it, so the key stands over the drawing
 * and costs it no room.
 *
 * Args:
 *   corner : The class setting the key in its chart's own corner.
 *   marks  : Each mark the chart draws, in the order the key stacks them.
 */
export const markKey = (corner: string, marks: readonly Named[]): VNode => h('div', {
  'aria-label' : 'What each mark stands for',
  'class'      : ['tm-mark-key', corner],
  'role'       : 'list'
}, marks.map(one => h('div', {
  class    : ['tm-mark-key-row', one.hue],
  role     : 'listitem',
  style    : { '--tm-mark-ink': one.ink, '--tm-mark-word': one.word },
  tabindex : 0
}, [
  h('span', { class: 'tm-caps tm-mark-key-name' }, one.shows
    ? [h('span', { class: 'visually-hidden' }, one.name), one.shows]
    : one.name),
  one.mark
])))
