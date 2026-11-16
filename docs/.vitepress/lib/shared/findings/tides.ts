import shipped from '../../rendered/tides.json' with { type: 'json' }

import { rowsOf } from '../common/columns.ts'

/**
 * The fit less NOAA's constant at one station for one constituent, the
 * amplitude in millimeters and the Greenwich phase lag in degrees.
 */
export interface Checked {
  readonly amplitude   : number
  readonly constituent : string
  readonly label       : string
  readonly phase       : number
}

/**
 * The departure from NOAA's constants of one constituent over stretches as
 * long as one low-cost gauge's record, pooled across the NOAA stations, the
 * amplitude in millimeters and the phase in degrees, beside the fewest
 * stretches any station fits.
 */
export interface Short {
  readonly amplitude   : number
  readonly constituent : string
  readonly days        : number
  readonly label       : string
  readonly phase       : number
  readonly stretches   : number
}

/**
 * How far a reading misses across a hidden gap of `hours`, through the tide
 * and along the straight line, in centimeters, over `trials` stretches.
 */
export interface Gap {
  readonly hours  : number
  readonly line   : number
  readonly tide   : number
  readonly trials : number
}

/**
 * Every check against NOAA's constants `tidemark compare` shipped.
 */
export const CHECKED = shipped.checked as readonly Checked[]

/**
 * Every short record's departure `tidemark compare` shipped, by the record's
 * length.
 */
export const SHORT: readonly Short[] = rowsOf<Short>(shipped.short)

/**
 * Every gap's miss `tidemark compare` shipped, from the shortest gap.
 */
export const GAPS = shipped.gaps as readonly Gap[]

/**
 * The constituents the fit is checked on, in the order the tables set them.
 */
export const CONSTITUENTS: readonly string[] = [...new Set(CHECKED.map(each => each.constituent))].toSorted()

/**
 * What raises each constituent the fit is checked on, in plain words, beside
 * its period in hours, as NOAA's list of harmonic constituents gives it.
 */
export const DESCRIBED: Readonly<Record<string, { hours: number, says: string }>> = {
  K1 : { hours: 23.93, says: 'The moon and sun once a day' },
  M2 : { hours: 12.42, says: 'The moon twice a day' },
  N2 : { hours: 12.66, says: 'The moon’s changing distance' },
  O1 : { hours: 25.82, says: 'The moon once a day' },
  S2 : { hours: 12, says: 'The sun twice a day' }
}

/**
 * Describes the constituent `name` in plain words with its period, to two
 * places of an hour.
 */
export const describedOf = (name: string): string =>
  `${DESCRIBED[name]!.says}, ${DESCRIBED[name]!.hours.toFixed(2)} h`

/**
 * The NOAA stations the fit is checked at, in the order the tables set them.
 */
export const STATIONS: readonly string[] = [...new Set(CHECKED.map(each => each.label))].toSorted()

/**
 * One record length's departures, every gauge sharing that length named
 * together.
 */
export interface Length {
  readonly days      : number
  readonly gauges    : readonly string[]
  readonly stretches : number
  readonly values    : Readonly<Record<string, Short>>
}

/**
 * Every record length the low-cost gauges hold, shortest first.
 */
export const LENGTHS: readonly Length[] = [...Map.groupBy(SHORT, each => each.days).entries()].map(([days, rows]) => ({
  days,
  gauges    : [...new Set(rows.map(row => row.label))],
  stretches : rows[0]!.stretches,
  values    : Object.fromEntries(rows.map(row => [row.constituent, row]))
}))

/**
 * Names a gap the way the tide page's table does, in minutes under an hour,
 * in hours under a day, and in days beyond.
 */
export const gapNamed = (hours: number): string =>
  hours < 1 ? `${hours * 60} min` : hours < 24 ? `${hours} h` : `${hours / 24} d`
