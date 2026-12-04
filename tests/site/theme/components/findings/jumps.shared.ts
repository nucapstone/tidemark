import type { mount } from '@vue/test-utils'

import * as jumps from '../../../../../docs/.vitepress/lib/shared/findings/jumps.ts'

/**
 * The text a band opens on for `station`, naming the gauge it measures.
 */
export const headed = (station: string): string =>
  `How far SWOT moved against ${station === jumps.ALL ? 'every gauge together' : `the gauge at ${jumps.namedOf(station)}`}, at each change`

/**
 * Whether `widget` holds the heading of `station`'s band, which wraps onto
 * lines of their own in a narrow column, so the lines are compared with their
 * breaks removed.
 */
export const holdsHead = (widget: ReturnType<typeof mount>, station: string): boolean =>
  widget.text().replaceAll(/\s+/gu, '').includes(headed(station).replaceAll(/\s+/gu, ''))

/**
 * The gauge a row names, which no row of every gauge together does.
 */
export const rowAt = (widget: ReturnType<typeof mount>, station: string) =>
  widget.findAll('[data-part=row]').find(row => row.attributes('data-station') === station)!

/**
 * A gauge with a row the figure does not open on.
 */
export const OTHER = 'NWLON_8413320'

/**
 * A gauge other than every gauge together and the one whose row is open.
 */
export const away = (widget: ReturnType<typeof mount>): string => {
  const open = widget.get('[data-part=row][aria-pressed=true]').attributes('data-station')
  return jumps.ROWS.find(row => row.station !== jumps.ALL && row.station !== open)!.station
}
