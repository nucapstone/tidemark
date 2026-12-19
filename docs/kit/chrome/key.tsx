import { tv }         from 'tailwind-variants/lite'
import type { VNode } from 'vue'

/**
 * The classes a widget dresses the parts of a key set out in tiles in beside
 * the key's own, meaning the list of tiles, the well of each, the mark drawn
 * in it, the words beneath it, the name heading them, and what it records.
 */
export type Dressing = Partial<Record<'drawn' | 'head' | 'tiles' | 'told' | 'well' | 'words', string>>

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
 * One tile of a key set out in tiles, meaning the entry it lights, the mark
 * drawn large in its well beside anything set by the mark, its name, what it
 * records, the hue its ring and its wash take when it is lit, and any class
 * the widget lays the tile out by among the others.
 */
export interface Tile {
  drawn   : string
  entry   : string
  hue     : string
  name    : VNode
  told    : string
  beside? : VNode
  class?  : string
}

/**
 * The parts of a key set out in tiles: each tile stands on a bubble with its
 * mark in a well above its words, ringing and washing in its own hue when lit
 * while the rest of the key dims its contents.
 */
const TILES = tv({
  slots: {
    base : 'tr tm-key-tiles grid list-none p-0 base:m-0 base:gap-16 max-48:base:grid-cols-1',
    tile : 'tm-key-tile relative isolate m-0 tm-bubble min-w-0 outline-none '
         + 'before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:corners-inherit '
         + 'before:border before:edge-key-hue/55 before:wash-key-hue/9 before:opacity-0 '
         + 'focus-visible:before:border-2 focus-visible:before:border-key-hue '
         + 'focus-visible:before:opacity-100 *:motion-safe:transition-opacity '
         + 'before:motion-safe:transition-opacity base:flex base:flex-col base:p-8 '
         + 'max-48:base:grid max-48:base:grid-cols-keyed max-48:base:items-start'
  },

  variants: {
    dimmed   : { false: {}, true: { tile: '*:opacity-45' } },
    lighting : { false: {}, true: { base: 'tm-key-lighting' } },
    lit      : { false: {}, true: { tile: 'tm-key-lit before:opacity-100' } }
  }
})

/**
 * The glyph of a mark a chart draws from markup or a node, at the size a key
 * sets it.
 */
export const drawn = (shape: string | VNode): VNode => typeof shape === 'string'
  ? <span class='tm-mark-key-mark base-child:block base-child:size-key-mark' innerHTML={shape} />
  : <span class='tm-mark-key-mark base-child:block base-child:size-key-mark'>{shape}</span>

/**
 * A chart's key, a column of marks in a corner of the drawing, each holding its
 * name back until a reader reaches for it, so the key stands over the drawing
 * and costs it no room.
 *
 * Args:
 *   corner : The class setting the key in its chart's own corner.
 *   marks  : Each mark the chart draws, in the order the key stacks them.
 */
export const markKey = (corner: string, marks: readonly Named[]): VNode => (
  <div aria-label='What each mark stands for' class={['tm-mark-key flex base:absolute base:z-2 base:flex-col base:items-center base:gap-5', corner]} role='list'>
    {marks.map(one => (
      <div
        class={['group/row tm-mark-key-row relative flex items-center rounded-8 p-2 focus-visible:outline-2 focus-visible:outline-mark-ink', one.hue]}
        role='listitem'
        style={{ '--tm-mark-ink': one.ink, '--tm-mark-word': one.word }}
        tabindex={0}
      >
        <span class='tm-mark-key-name pointer-events-none absolute top-1/2 right-full mr-6 translate-x-5 -translate-y-1/2 rounded-5 border border-rule bg-page px-6 py-3 caps whitespace-nowrap text-mark-word opacity-0 group-hover/row:translate-x-0 group-hover/row:opacity-100 group-focus-visible/row:translate-x-0 group-focus-visible/row:opacity-100 motion-safe:transition motion-safe:duration-move'>
          {one.shows ? <span class='visually-hidden'>{one.name}</span> : one.name}
          {one.shows}
        </span>
        {one.mark}
      </div>
    ))}
  </div>
)

/**
 * A key set out in tiles, each entry's mark drawn large in a well above its
 * name and what it records, which the front page sets under its drawing and a
 * page sets over what it keys. All of them stand at once, each a stop for the
 * keyboard's focus rather than a control to open, and the one a reader points
 * at lights while the rest of the key dims.
 *
 * Args:
 *   tiles   : Every entry the key names, in the order it sets them out.
 *   lit     : The entry a reader points at on the key.
 *   dressed : The classes the widget dresses the key's parts in.
 */
export const keyTiles = (tiles: readonly Tile[], lit?: string, dressed: Dressing = {}): VNode => {
  const lighting = Boolean(lit)
  return (
    <ul class={[TILES({ lighting }).base(), dressed.tiles]}>
      {tiles.map(tile => {
        const on = tile.entry === lit
        return (
          <li
            class={[TILES({ dimmed: lighting && !on, lit: on }).tile(), tile.class]}
            data-entry={tile.entry}
            style={{ '--tm-key-hue': tile.hue }}
            tabindex={0}
          >
            <div class={['tm-key-well relative flex-none place-items-center rounded-4 tm-card-well bg-sunken base:grid base:h-96 max-48:base:h-88', dressed.well]}>
              <span class={['tm-key-drawn base-child:h-64 base-child:w-60 max-48:base-child:h-48 max-48:base-child:w-45', dressed.drawn]} innerHTML={tile.drawn} />
              {tile.beside}
            </div>
            <div class={['tm-key-words base:p-16 max-48:base:px-16 max-48:base:pt-6 max-48:base:pb-10', dressed.words]}>
              <p class={['tm-key-head m-0 text-ink base:leading-1.55', dressed.head]}>{tile.name}</p>
              <p class={['tm-key-told mb-0 font-500 text-pretty text-quiet base:mt-8 base:text-14/1.55 max-48:base:mt-4', dressed.told]}>{tile.told}</p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
