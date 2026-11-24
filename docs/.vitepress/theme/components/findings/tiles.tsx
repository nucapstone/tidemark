import { tv }                       from 'tailwind-variants/lite'
import type { FunctionalComponent } from 'vue'

import * as records    from '../../../lib/shared/findings/records.ts'
import type { Aim }    from './aim.ts'
import { SmallTarget } from './target.tsx'

interface Props {
  readonly aim     : Aim
  readonly columns : number
  readonly width   : number
}

/**
 * The gap between two tiles and the room about a tile's target, in pixels.
 */
const SPACE = { gap: 4, pad: 4 } as const
/**
 * A gauge's tile, washed in the accent where a pointer reaches it and edged in
 * it where the gauge is picked.
 */
const TILE = tv({
  slots: {
    days : 'absolute top-0 right-0 rounded-12 border border-rule bg-raised px-6 font-numerals text-11 '
         + 'whitespace-nowrap text-quiet tabular-nums',
    name : 'block min-w-0 font-text text-12/1.25 hyphens-manual text-ink',
    tile : 'relative grid w-full cursor-pointer content-start gap-6 rounded-12 p-4 text-left '
         + 'focus-visible:focus-ring motion-safe:transition-colors motion-safe:duration-hover'
  },

  variants: {
    picked: {
      false : { tile: 'hover:wash-toronto-shown/6' },
      true  : {
        name : 'font-600',
        tile : 'wash-toronto-shown/12 haloed-toronto-shown/45 inset-ring-1 inset-ring-toronto-shown'
      }
    }
  }
})

/**
 * A run of gauges as tiles, shortest record first, each holding its target, its
 * name, and its days on a chip at its corner.
 */
export const Tiles: FunctionalComponent<Props> = ({ aim: { lighting, reach, small }, columns, width }) => {
  const size = Math.floor((width - (columns - 1) * SPACE.gap) / columns) - 2 * SPACE.pad
  return (
    <ul
      aria-label='Gauges, shortest record first'
      class='m-0 grid list-none gap-x-4 gap-y-8 p-0'
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {records.GAUGES.map((gauge, at) => {
        const parts = TILE({ picked: gauge === reach.picked.value })
        return (
          <li class='m-0 min-w-0'>
            <button {...reach.marks(gauge)} class={parts.tile()}>
              <SmallTarget hits={small[at]!} lit={lighting.lit.value} size={size} />
              <span class={parts.name()}>{records.namedOf(gauge)}</span>
              <span class={parts.days()}>{`${gauge.days.toLocaleString('en-US')}d`}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
