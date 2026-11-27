import shipped from '../../rendered/jumps.json' with { type: 'json' }

import { rowsOf }                              from '../common/columns.ts'
import { STATIONS }                            from '../gauges/map/stations.ts'
import { GAUGES as LABELLED }                  from '../residuals/residuals.ts'
import { type Product, productOf, productsIn } from './spreads.ts'

export type { Product } from './spreads.ts'

/**
 * The jump one change makes in SWOT less the gauge for one product and
 * correction, at one gauge or across every gauge where `station` is empty, as
 * `tidemark measure` ships it, the jump and its 95% interval in centimeters
 * beside the days the change spans, the days each window holds, and the
 * passes and samples on either side.
 */
export interface Jump {
  readonly after          : number
  readonly before         : number
  readonly change         : string
  readonly corrected      : boolean
  readonly days           : number
  readonly end            : string
  readonly file           : string
  readonly high           : number
  readonly jump           : number
  readonly kind           : string
  readonly level          : string
  readonly low            : number
  readonly samples_after  : number
  readonly samples_before : number
  readonly start          : string
  readonly station        : string | null
}

/**
 * Every jump `tidemark measure` shipped.
 */
export const JUMPS: readonly Jump[] = rowsOf(shipped.jumps)

/**
 * Every product the jumps file holds a jump of, Level 3 first.
 */
export const PRODUCTS: readonly Product[] = productsIn(JUMPS)

/**
 * Every jump of the product `key`, in the order the jumps file keeps them.
 */
export const inProduct = (key: string): readonly Jump[] => JUMPS.filter(jump => productOf(jump) === key)

/**
 * How far from zero the farthest end of any interval of `held` reaches, in
 * centimeters, or 5 cm where none reaches that far.
 */
export const reachOf = (held: readonly Jump[]): number =>
  Math.max(5, ...held.flatMap(jump => [Math.abs(jump.low), Math.abs(jump.high)]))

/**
 * The name a figure sets for the gauge `station`, the label `tidemark
 * compare` ships for it, or every gauge where the jump names none.
 */
export const namedOf = (station: string | null): string =>
  station === null ? 'Every gauge' : LABELLED.find(each => each.station === station)?.label ?? station

/**
 * The four changes the figure sets, a switch in each product's processing and
 * the raising of the sensors at Machias.
 */
export type Key = 'expert' | 'l2' | 'l3' | 'sensor'

/**
 * The jump one change makes at one gauge, or across every gauge, with the
 * correction applied and left out.
 */
export interface Cell {
  readonly applied : Jump
  readonly cause   : Key
  readonly leftOut : Jump
  readonly name    : string
  readonly station : string
}

/**
 * One change, its words, the days its windows span, and the jump it makes at
 * each gauge.
 */
export interface Cause {
  readonly cells : readonly Cell[]
  readonly key   : Key
  readonly name  : string
  readonly tag   : string
  readonly when  : string
}

/**
 * The station every gauge together stands under.
 */
export const ALL = 'every gauge'

/**
 * The name a drawing sets for a gauge, the place a reader knows it by.
 */
const SHORT: Readonly<Record<string, string>> = {
  'Greenstream_tide_ME_RKL'                : 'Apprenticeshop',
  'Hohonu_tide_Bath_ME'                    : 'Bath',
  'Hohonu_tide_Boothbay_Harbor_ME'         : 'Boothbay Harbor',
  'Hohonu_tide_Cape_Neddick_River_York_ME' : 'Cape Neddick',
  'Hohonu_tide_East_Boothbay_ME'           : 'East Boothbay',
  'Hohonu_tide_Fore_River_Portland_ME'     : 'Fore River',
  'Hohonu_tide_ME_JON'                     : 'Jonesport',
  'Hohonu_tide_Machias_radar'              : 'Machias radar',
  'Hohonu_tide_Machias_ultrasonic'         : 'Machias sonic',
  'NWLON_8411060'                          : 'Cutler',
  'USGS_tide_Saco_ME'                      : 'Camp Ellis',
  'brown_tide_ME_RLB'                      : 'Lindsey Brook',
  'brown_tide_ME_RPL'                      : 'Rockland Landing'
}

/**
 * Where a gauge stands along the coast, rising from Kittery toward Eastport,
 * by its longitude and latitude weighed so the coast's slant orders them,
 * every gauge together ahead of them all.
 */
const alongOf = (station: string): number => {
  const place = STATIONS.find(each => each.station === station)
  return station === ALL ? -Infinity : place ? place.longitude * 0.8 + place.latitude : 0
}

/**
 * A day as a reader says it, the month's short name and the day, and the year
 * where `year` is set.
 */
export const dayOf = (iso: string, year = false): string =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC', ...year && { year: 'numeric' } })

/**
 * The cells of the jumps `kept` holds, one per gauge with the correction both
 * applied and left out, along the coast.
 */
const cellsOf = (cause: Key, kept: (jump: Jump) => boolean): Cell[] =>
  [...Map.groupBy(JUMPS.filter(kept), jump => jump.station ?? ALL)].flatMap(([station, group]) => {
    const applied = group.find(jump => jump.corrected)
    const leftOut = group.find(jump => !jump.corrected)
    const name    = station === ALL ? 'Every gauge' : SHORT[station] ?? namedOf(station).split(',')[0]!
    return applied && leftOut ? [{ applied, cause, leftOut, name, station }] : []
  }).toSorted((a, b) => alongOf(a.station) - alongOf(b.station))

const causeOf = (key: Key, name: string, tag: string, kept: (jump: Jump) => boolean): Cause => {
  const cells          = cellsOf(key, kept)
  const { end, start } = cells[0]!.applied
  return { cells, key, name, tag, when: `${dayOf(start)} to ${dayOf(end, true)}` }
}

const switched = (product: string) => (jump: Jump): boolean =>
  jump.kind === 'temporality' && productOf(jump) === product

/**
 * The four changes, in the order the section above the figure sets them.
 */
export const CAUSES: readonly Cause[] = [
  causeOf('l3', 'Level 3 switched', 'Level 3', switched('l3 Unsmoothed')),
  causeOf('l2', 'Level 2 switched', 'Level 2', switched('l2 Unsmoothed')),
  causeOf('expert', 'Level 2 Expert switched', 'Expert', switched('l2 Expert')),
  causeOf('sensor', 'Sensors raised', 'Sensor', jump => jump.kind === 'sensor' && jump.level === 'l2' && jump.file === 'Unsmoothed')
]

/**
 * Every gauge any change measures a jump at, along the coast from the
 * southwest, every gauge together first, each beside its name.
 */
export const ROWS = [...new Map(CAUSES.flatMap(cause => cause.cells).map(cell => [cell.station, cell.name]))]
  .map(([station, name]) => ({ name, station }))
  .toSorted((a, b) => alongOf(a.station) - alongOf(b.station))

/**
 * The jump of each change at `station`, in the order the changes are set.
 */
export const at = (station: string): Cell[] => CAUSES.flatMap(cause => cause.cells.filter(cell => cell.station === station))

/**
 * Whether the 95% interval of a jump holds only values on one side of zero.
 */
export const clear = (cell: Cell): boolean => cell.applied.high < 0 || cell.applied.low > 0
