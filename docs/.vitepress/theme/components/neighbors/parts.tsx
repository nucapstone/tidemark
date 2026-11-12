
import type { VNode } from 'vue'

import { centimeters, figure } from '../../../lib/shared/common/lengths.ts'
import { SERIES }           from '../../../lib/shared/identity/palette.ts'
import { SIDES, STATIONS, type Side } from '../../../lib/shared/neighbors/neighbors.ts'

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
