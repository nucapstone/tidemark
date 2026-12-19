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
 * The glyph of a mark a chart draws from markup or a node, at the size a key
 * sets it.
 */
export const drawn = (shape: string | VNode): VNode => typeof shape === 'string'
  ? <span class='tm-mark-key-mark' innerHTML={shape} />
  : <span class='tm-mark-key-mark'>{shape}</span>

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
  <div aria-label='What each mark stands for' class={['tm-mark-key', corner]} role='list'>
    {marks.map(one => (
      <div
        class={['group/row tm-mark-key-row', one.hue]}
        role='listitem'
        style={{ '--tm-mark-ink': one.ink, '--tm-mark-word': one.word }}
        tabindex={0}
      >
        <span class='tm-mark-key-name'>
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
    <ul class={['tr tm-key-tiles', lighting ? 'tm-key-lighting' : '', dressed.tiles]}>
      {tiles.map(tile => {
        const on = tile.entry === lit
        return (
          <li
            class={[
              'tm-bubble tm-key-tile focus-visible:before:border-2 focus-visible:before:border-key-hue focus-visible:before:opacity-100',
              on ? 'tm-key-lit before:opacity-100' : lighting ? '*:opacity-45' : '',
              tile.class
            ]}
            data-entry={tile.entry}
            style={{ '--tm-key-hue': tile.hue }}
            tabindex={0}
          >
            <div class={['tm-card-well tm-key-well', dressed.well]}>
              <span class={['tm-key-drawn', dressed.drawn]} innerHTML={tile.drawn} />
              {tile.beside}
            </div>
            <div class={['tm-key-words', dressed.words]}>
              <p class={['tm-key-head', dressed.head]}>{tile.name}</p>
              <p class={['tm-key-told', dressed.told]}>{tile.told}</p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
