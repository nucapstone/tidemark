import { Lighting, Reach, inline, keyTiles } from '@tidemark/kit/chrome'
import { tv } from 'tailwind-variants/lite'
import { type VNode, shallowRef } from 'vue'

import { COLUMNS, type Held, type Holder, HOLDERS, ORDER, PARTS as SHARED, breaking, fingerprint, heldBy, holds, said } from './columns.tsx'

/**
 * The sheet's parts: a row of tiles no taller than their marks, and a column's
 * name that dims when a tile it does not fall under is lit.
 */
export const PARTS = tv({
  slots: {
    dim    : 'opacity-25',
    drawn  : '*:size-46 @max-600:*:size-30',
    held   : 'wash-muted-shown/18',
    label  : 'font-numerals text-12.5 font-500 tracking-0.1 wrap-anywhere text-ink uppercase @max-600:text-11.5',
    pip    : 'size-7 flex-none rounded-pill @max-600:size-5',
    pips   : 'flex flex-none items-center gap-3 @max-600:gap-2',
    row    : [
      'flex w-full cursor-pointer break-inside-avoid items-baseline gap-8 rounded-6 px-8 py-4 text-left',
      'focus-visible:focus-ring motion-safe:transition-opacity motion-safe:duration-settle @max-600:gap-5 @max-600:px-4'
    ],
    tile   : 'flex-row items-center gap-4 p-4',
    tiles  : 'my-0 grid-cols-3 gap-8',
    told   : 'hidden',
    well   : 'h-56 w-64 @max-600:hidden',
    words  : 'min-w-0 px-8 py-4 @max-600:px-4',
    head   : 'text-14/1.25 @max-600:text-12/1.25',
    slotted: 'col-start-1 row-start-1 min-w-0'
  }
})

/**
 * The lighting of the tiles and the column a reader holds, the table's first
 * column held until a reader reaches another.
 */
export function useHolding(): { lighting: Lighting<Holder>, reach: Reach<Held> } {
  return { lighting: new Lighting<Holder>(ORDER), reach: new Reach<Held>(shallowRef(COLUMNS[0]!)) }
}

/**
 * The three tiles at their shortest, each a fingerprint of the table's columns
 * beside its name and how many it holds.
 */
export const shortTiles = (lit: Holder | undefined): VNode => {
  const parts = PARTS()
  return keyTiles(ORDER.map(holder => ({
    class : parts.tile(),
    drawn : fingerprint(holder, HOLDERS[holder].hue),
    entry : holder,
    hue   : HOLDERS[holder].hue,
    name  : <span>{HOLDERS[holder].name}{'\u00A0·\u00A0'}<span class='tabular-nums'>{heldBy(holder).length}</span></span>,
    told  : ''
  })), lit, {
    drawn : parts.drawn(),
    head  : parts.head(),
    tiles : parts.tiles(),
    told  : parts.told(),
    well  : parts.well(),
    words : parts.words()
  })
}

/** The three pips of a column, in the order the tiles stand in. */
export const pips = (column: Held): VNode => {
  const parts = PARTS()
  return (
    <span aria-hidden='true' class={parts.pips()}>
      {ORDER.map(holder => <span class={[parts.pip(), holds(holder, column) ? HOLDERS[holder].well : 'bg-rule']} />)}
    </span>
  )
}

/**
 * What the tile or the column a reader holds says, in one place as tall as the
 * longest of them, every other's words kept beneath it unseen, so nothing moves.
 */
export const Said = (props: { class?: string, column: Held, lit: Holder | undefined }): VNode => {
  const parts  = PARTS()
  const shared = SHARED()
  const seen   = (is: boolean): string => `${parts.slotted()} ${is ? 'visible' : 'invisible'}`
  return (
    <div aria-live='polite' class={['grid', props.class]}>
      {ORDER.map(holder => (
        <div aria-hidden={props.lit !== holder} class={seen(props.lit === holder)}>
          <span class={[shared.head(), HOLDERS[holder].text]}>{HOLDERS[holder].name}</span>
          <p class={shared.said()}>{inline(HOLDERS[holder].told, shared.code())}</p>
        </div>
      ))}
      {COLUMNS.map(column => (
        <div aria-hidden={props.lit !== undefined || column !== props.column} class={seen(props.lit === undefined && column === props.column)}>
          <span class={shared.name()}>{breaking(column.name)}</span>
          <p class={shared.said()}>{said(column)}</p>
        </div>
      ))}
    </div>
  )
}
