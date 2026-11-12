import { everyValue } from '@tidemark/kit/chrome'
import type { Ref, VNode } from 'vue'

import { centimeters, figure } from '../../../lib/shared/common/lengths.ts'
import { SERIES }           from '../../../lib/shared/identity/palette.ts'
import { SIDES, STATIONS, type Side } from '../../../lib/shared/neighbors/neighbors.ts'
import { LOOK, useColumn }  from '../../shared/drawn.tsx'

/**
 * A length in centimeters as the figures write one, signed unless `signed`
 * is false.
 */
export const cm = (value: number, signed = true): string => centimeters(value, { signed })

/**
 * A side's hourly correlation to two places.
 */
export const correlationOf = (side: Side): string => figure(side.correlation, { places: 2 })

/**
 * One card of a figure, its name in small capitals and a value in the
 * numerals on one baseline, over its drawing and the foot where one is given.
 */
export const cardOf = (name: string, value: string, body: VNode, foot: VNode | null = null): VNode => (
  <section class={[LOOK.chart(), 'grid min-w-0 grid-cols-1 content-start gap-10 px-14 pt-12 pb-12']}>
    <div class='flex min-h-20 min-w-0 items-baseline justify-between gap-12'>
      <p class='m-0 truncate caps text-quiet'>{name}</p>
      <span class='shrink-0 font-numerals text-13 text-ink uppercase tabular-nums'>{value}</span>
    </div>
    {body}
    {foot}
  </section>
)

/**
 * A mark that glides by its transform and fades, holding still where a reader
 * prefers reduced motion.
 */
export const GLIDE = 'motion-safe:transition-[transform,opacity] duration-settle ease-glide'

/**
 * The paint of each of the first four series hues, the class its marks fill
 * with, the one its lines stroke with, and the one its swatch takes.
 */
const PAINT: Readonly<Record<string, Paint>> = {
  cashmere : { bg: 'bg-cashmere-shown', fill: 'fill-cashmere-shown', pen: 'pen-cashmere-shown' },
  celadon  : { bg: 'bg-celadon-shown', fill: 'fill-celadon-shown', pen: 'pen-celadon-shown' },
  toronto  : { bg: 'bg-toronto-shown', fill: 'fill-toronto-shown', pen: 'pen-toronto-shown' },
  ube      : { bg: 'bg-ube-shown', fill: 'fill-ube-shown', pen: 'pen-ube-shown' }
}

/**
 * The classes one gauge's marks take.
 */
export interface Paint {
  readonly bg   : string
  readonly fill : string
  readonly pen  : string
}

/**
 * The series hue the gauge filed under `station` takes, in the order a chart
 * takes the series hues.
 */
export const paintOf = (station: string): Paint => PAINT[SERIES[STATIONS.indexOf(station)]!]!

/**
 * A gauge's words in small capitals after a swatch of its hue.
 */
export const swatched = (station: string, said: string): VNode => (
  <span class='inline-flex min-w-0 items-baseline gap-6'>
    <span aria-hidden='true' class={['inline-block size-8 shrink-0 rounded-pill', paintOf(station).bg]} />
    <span class='truncate'>{said}</span>
  </span>
)

/**
 * The line at a card's foot, a name in small capitals and its value in the
 * numerals on one baseline, holding its room while either changes.
 */
export const footOf = (name: string, value: string): VNode => (
  <div class='flex min-h-20 items-baseline justify-between gap-12 border-t border-rule pt-8'>
    <span class='min-w-0 truncate caps text-quiet'>{name}</span>
    <span class='shrink-0 font-numerals text-13 text-ink uppercase tabular-nums'>{value}</span>
  </div>
)

/**
 * The readout a figure leads with, a figure in the display serif in a slot of
 * fixed width over one quiet line, set to the end of its row or its start.
 */
export const readoutOf = (value: string, said: string, end: boolean): VNode => (
  <div class={['grid min-w-0 content-start gap-4', end ? 'text-end' : 'text-start']}>
    <span class='font-title text-32/normal text-ink tabular-nums'>{value}</span>
    <p class='m-0 truncate font-text text-15/normal text-quiet'>{said}</p>
  </div>
)

/**
 * What a mark a reader presses to show it alone takes, so a press or Enter or
 * the space bar shows it and a second one shows every mark again.
 */
export function pressOf(on: Ref<number | null>, at: number, label: string): Record<string, unknown> {
  const toggle = () => { on.value = on.value === at ? null : at }
  return {
    'aria-label'   : label,
    'aria-pressed' : on.value === at,
    'onClick'      : toggle,
    'onKeydown'    : (event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle() } },
    'role'         : 'button',
    'tabindex'     : 0
  }
}

/**
 * Whether the mark at `at` stands at full strength, as every mark does while
 * none is pressed.
 */
export const litAt = (on: Ref<number | null>, at: number): boolean => on.value === null || on.value === at

/**
 * Every side's numbers as a table, the gauge, the neighbor, the span, the
 * mean gap, the correlation, and the passes beside their median.
 */
export const sidesTable = (): VNode[] => [
  <table>
    <thead>
      <tr>{['Gauge', 'Neighbor', 'From', 'To', 'Mean Gap', 'Correlation', 'Passes', 'Median'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {SIDES.map((side: Side) => (
        <tr>
          <td>{side.label}</td>
          <td>{side.neighbor_label}</td>
          <td>{side.start}</td>
          <td>{side.end}</td>
          <td>{cm(side.gap)}</td>
          <td>{correlationOf(side)}</td>
          <td>{side.passes ?? 0}</td>
          <td>{side.median === null ? '' : cm(side.median)}</td>
        </tr>
      ))}
    </tbody>
  </table>
]

/**
 * What one figure of the gauges set beside a neighbor holds, its column, the
 * column's width less the card's padding, and whether it lays out narrow.
 */
export function useFigure() {
  const { across, box, narrow } = useColumn(560)
  return { across, box, narrow, width: () => across.value - 30 }
}

export type Figure = ReturnType<typeof useFigure>

/**
 * A figure as the site's figures stand, its parts one under the next in the
 * column measured for its width, with every value `table` sets folded shut
 * beneath.
 */
export const figureOf = (figured: Figure, visual: string, parts: readonly (VNode | null)[], table: () => VNode[]): VNode => (
  <div class={LOOK.base()} data-visual={visual} ref={figured.box}>
    {parts}
    {everyValue(table)}
  </div>
)
