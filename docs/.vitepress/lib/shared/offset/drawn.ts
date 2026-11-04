import * as svg from '@tidemark/kit/drawing'

/**
 * The classes one hue paints a drawing's parts in: a mark's fill and its
 * stroke, and words, each a step that reads on both schemes' grounds.
 */
export interface Hue {
  fill   : string
  stroke : string
  text   : string
}

/**
 * How a part comes in as the drawing plays: fading in, growing down from its
 * top or up from its foot, or lifting from the level the widget sets it at.
 */
export type Move = 'down' | 'fade' | 'lift' | 'up'

/**
 * The hue of each part: the bench mark, the offset between the datums,
 * VDatum's offset beside it, and the two datums the offset spans, NAVD 88 in
 * the sand the site's datums take and a tidal datum in the water's own blue.
 */
export const HUES: Readonly<Record<'mark' | 'navd' | 'offset' | 'tidal' | 'vdatum', Hue>> = {
  mark   : { fill: 'fill-celadon-shown', stroke: 'stroke-celadon-shown', text: 'fill-celadon-text' },
  navd   : { fill: 'fill-cashmere-shown', stroke: 'stroke-cashmere-shown', text: 'fill-cashmere-text' },
  offset : { fill: 'fill-apricot-shown', stroke: 'stroke-apricot-shown', text: 'fill-apricot-text' },
  tidal  : { fill: 'fill-toronto-shown', stroke: 'stroke-toronto-shown', text: 'fill-deep' },
  vdatum : { fill: 'fill-ube-shown', stroke: 'stroke-ube-shown', text: 'fill-ube-text' }
}
/**
 * How each kind of move comes in, from where the widget holds it until its
 * step plays.
 */
const MOVES: Readonly<Record<Move, string>> = {
  down : 'origin-top transform-fill data-ahead:scale-y-0 motion-safe:transition-transform motion-safe:duration-travel',
  fade : 'data-ahead:opacity-0 motion-safe:transition-opacity motion-safe:duration-settle',
  lift : 'motion-safe:transition-transform motion-safe:duration-travel',
  up   : 'origin-bottom transform-fill data-ahead:scale-y-0 motion-safe:transition-transform motion-safe:duration-travel'
}
/**
 * How a part a reader points at reads: a pointer over it, and set back while
 * another part is shown.
 */
const POINTED = 'group cursor-pointer outline-none data-dim:opacity-30 motion-safe:transition-opacity'
/**
 * How a part's further words come in while a reader holds it, set a little
 * below where they rest until they are shown.
 */
const REVEALED = 'pointer-events-none translate-y-3 opacity-0 data-shown:translate-y-0 data-shown:opacity-100 motion-safe:transition motion-safe:duration-zoom'

/**
 * A plain line in the body face at the step `size` names, set clear of the
 * lines it stands over, each glyph edged in the page's own ground.
 */
export const cleared = (content: string, at: svg.Point, size: string): string => said(content, at, size)
  .replace('<text ', '<text paint-order="stroke" stroke-linejoin="round" ')
  .replace('class="', 'class="stroke-page stroke-4 ')

/**
 * Parts that come in at `step` as the drawing plays, each moving as `move`
 * names, where a lift rises `lift` units into place.
 */
export const moving = (
  step     : number,
  move     : Move,
  children : readonly string[],
  lift     : number
): string => svg.el('g', {
  'class'     : MOVES[move],
  'data-step' : step,
  ...lift ? { 'data-lift': lift } : {}
}, children)

/**
 * The drawing's plate over `box`, in the units its parts are drawn in, which
 * scales to the column it stands in.
 */
export const plate = (box: svg.Box, label: string, children: readonly string[]): string =>
  svg.root(box, { 'aria-label': label, 'class': 'tr block h-auto w-full', 'role': 'group' }, children)

/**
 * The parts drawing the part keyed `key`, a button named by the words it
 * shows, marked with its key so the widget lights it when a reader points at
 * it or focuses it.
 */
export const pointed = (key: string, children: readonly string[]): string => svg.el('g', {
  'class'     : POINTED,
  'data-part' : key,
  'role'      : 'button',
  'tabindex'  : 0
}, children)

/**
 * Words the drawing leaves off until a reader holds the part keyed `key`,
 * coming in `order` places into its sequence, and hidden from assistive
 * technology, the card reading out the part's sentence in their place.
 */
export const revealed = (key: string, order: number, children: readonly string[]): string =>
  svg.el('g', { 'aria-hidden': 'true', 'class': REVEALED, 'data-order': order, 'data-reveal': key }, children)

/**
 * A plain line in the body face at the step `size` names.
 */
export const said = (content: string, [x, y]: svg.Point, size: string, anchor = 'start'): string =>
  svg.words(content, { 'class': size, 'text-anchor': anchor, 'x': x, 'y': y })
