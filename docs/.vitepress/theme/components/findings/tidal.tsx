import { keyTiles }   from '@tidemark/kit/chrome'
import * as svg       from '@tidemark/kit/drawing'
import { tv }         from 'tailwind-variants/lite'
import { type VNode } from 'vue'

import { figure } from '../../../lib/shared/common/lengths.ts'
import * as tides from '../../../lib/shared/findings/tides.ts'
import { LOOK }   from '../../shared/drawn.tsx'
import { PARTS }  from './parts.tsx'

/**
 * Which departure a reader reads, the amplitude's or the phase's.
 */
export type Part = 'amplitude' | 'phase'

/**
 * Where a plot sits inside its drawing, in pixels from each edge, and its
 * height.
 */
export const FRAME = { bottom: 46, left: 48, right: 14, tall: 280, top: 30 }
/**
 * The hue each constituent takes, in the order of the chart series, each the
 * shade that clears the non-text ratio on both schemes, and the color its tile
 * in the key washes in when a reader reaches it.
 */
export const HUES: Readonly<Record<string, { color: string, fill: string, pen: string }>> = Object.fromEntries(([
  ['fill-toronto-shown', 'pen-toronto-shown stroke-1.5', 'var(--color-toronto-shown)'],
  ['fill-cashmere-shown', 'pen-cashmere-shown stroke-1.5', 'var(--color-cashmere-shown)'],
  ['fill-celadon-shown', 'pen-celadon-shown stroke-1.5', 'var(--color-celadon-shown)'],
  ['fill-ube-shown', 'pen-ube-shown stroke-1.5', 'var(--color-ube-shown)'],
  ['fill-seacaller-shown', 'pen-seacaller-shown stroke-1.5', 'var(--color-seacaller-shown)']
] as const).map(([fill, pen, color], at) => [tides.CONSTITUENTS[at]!, { color, fill, pen }]))
/**
 * The key's parts, a row of tiles no taller than their marks, three across
 * on a wide column and one under the next on a narrow one, each naming its
 * constituent over what raises it and its period.
 */
const KEYED = tv({
  slots: {
    box   : '@container',
    drawn : '*:size-24',
    head  : 'font-text text-15/1.25 font-600 text-ink',
    tile  : 'flex-row items-center gap-4 p-4',
    tiles : 'my-0 grid-cols-3 gap-6 @max-600:grid-cols-1',
    told  : 'm-0 text-13/1.35',
    well  : 'h-36 w-40',
    words : 'min-w-0 px-6 py-2'
  }
})()
/**
 * The name of each departure, its unit as a symbol, and its unit in words.
 */
export const PARTED: Readonly<Record<Part, { title: string, unit: string, word: string }>> = {
  amplitude : { title: 'Wave height', unit: 'mm', word: 'mm' },
  phase     : { title: 'Timing', unit: '°', word: 'degrees' }
}

/**
 * The key to the constituents' marks, a tile for each naming the
 * constituent, what raises it, and its period beside a dot on a short run of
 * its line, every tile standing at once.
 */
export const constituentKey = (): VNode => (
  <div class={KEYED.box()}>
    {keyTiles(tides.CONSTITUENTS.map(name => ({
      drawn : `<svg viewBox="0 0 20 20" aria-hidden="true"><path class="${HUES[name]!.pen}" d="${svg.level(10, 2, 18)}"/><circle class="${HUES[name]!.fill}" cx="10" cy="10" r="3.5"/></svg>`,
      entry : name,
      hue   : HUES[name]!.color,
      name  : <span>{name}</span>,
      told  : tides.describedOf(name),
      class : KEYED.tile()
    })), undefined, { drawn: KEYED.drawn(), head: KEYED.head(), tiles: KEYED.tiles(), told: KEYED.told(), well: KEYED.well(), words: KEYED.words() })}
  </div>
)

/**
 * Gridlines across a log axis, each value set at the plot's left edge.
 */
export const logGrid = (ticks: readonly number[], y: (value: number) => number, left: number, right: number): VNode[] =>
  ticks.flatMap(value => [
    <path class={PARTS.grid()} d={svg.level(y(value), left, right)} />,
    <text class={LOOK.label()} text-anchor='end' x={left - 6} y={svg.fmt(y(value) + 4)}>{figure(value, { trimmed: true })}</text>
  ])

/**
 * The values from `lo` to `hi` a log axis marks, each 1, 2, or 5 times a
 * power of ten.
 */
export const logTicks = (lo: number, hi: number): number[] =>
  svg.range(Math.floor(Math.log10(lo)), Math.ceil(Math.log10(hi)), 1)
    .flatMap(power => [1, 2, 5].map(step => step * 10 ** power))
    .filter(value => value >= lo && value <= hi)

/**
 * Places `value` on a log axis from `lo` to `hi` across `from` to `to`
 * pixels.
 */
export const logged = (lo: number, hi: number, from: number, to: number) => (value: number): number =>
  svg.lerp(from, to, (Math.log(value) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)))
