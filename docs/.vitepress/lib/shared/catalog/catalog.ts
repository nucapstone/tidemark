import * as svg from '@tidemark/kit/drawing'

import { type Column, PUBLISHERS, holdingOf } from '../data/holdings.ts'
import * as gauges                            from '../gauges/map/stations.ts'
import { inWords }                            from '../common/listed.ts'
import { CATALOG, type Place }                from './schemas.ts'

/**
 * One value a gauge's row holds in a column, as the catalog writes it.
 */
type Cell = boolean | number | string | null

/**
 * One column of the catalog, as its table of columns lists it, beside each
 * place a rebuild fills it from, which is two for a column either service
 * fills.
 */
export interface Filled extends Column {
  places: readonly Place[]
}

/**
 * The columns one place, or one pair of places, fills, beside those places.
 */
export interface Group {
  columns : readonly Filled[]
  places  : readonly Place[]
}

/**
 * How many of the gauges one service lists hold a column, out of how many it
 * lists.
 */
export interface Tally {
  held : number
  of   : number
}

/**
 * One value a column holds, with the gauges holding it and the hue it takes,
 * where `null` stands for the gauges a column leaves empty.
 */
export interface Value {
  hue      : string
  stations : readonly string[]
  value    : string | null
}

/**
 * The values a column holds across every gauge, most held first and the empty
 * gauges last, where `each` marks a column holding more values than the
 * catalog has hues for, which then reads as held or empty.
 */
export interface Values {
  each   : boolean
  values : readonly Value[]
}

/**
 * Every gauge in the order the coast runs, west to east, as a reader's eye runs
 * along the chart.
 */
export const ALONG: readonly string[] = gauges.STATIONS.toSorted((one, two) => one.longitude - two.longitude)
  .map(station => station.station)
/**
 * Every column of the catalog, in the order the table writes them, each beside
 * the places it is filled from.
 */
export const COLUMNS: readonly Filled[] = holdingOf('catalog').tables[0]!.columns
  .map(({ filled, holds, name }) => ({ filled, holds, name, places: placesOf(filled!) }))
/**
 * How many gauges the catalog carries.
 */
export const GAUGES = gauges.STATIONS.length

/**
 * The arc one gauge takes on the ring, the `index`th clockwise from the top,
 * with a gap either side of it, each end rounded to a tenth as a drawing is
 * written.
 */
export function arc(index: number): string {
  const { gap, r, size } = CATALOG.ring
  const step             = 360 / GAUGES
  const middle           = size / 2
  const [from, to]       = [index * step + gap / 2, (index + 1) * step - gap / 2].map(degrees => (degrees - 90) * Math.PI / 180) as [number, number]
  const at               = (angle: number): string => `${svg.fmt(middle + r * Math.cos(angle))} ${svg.fmt(middle + r * Math.sin(angle))}`
  return `M${at(from)}A${r} ${r} 0 0 1 ${at(to)}`
}
/**
 * Every gauge the ERDDAP lists, and every station CO-OPS lists, which the card
 * counts apart, each under the key of the service whose `source` its row
 * carries.
 */
const LISTED = Map.groupBy(gauges.STATIONS, station => PUBLISHERS.find(one => one.source === station.source)!.key)
/**
 * Every gauge's row, under the gauge's key, as the catalog writes each cell.
 */
const ROWS: ReadonlyMap<string, ReadonlyMap<string, Cell>> =
  new Map(gauges.STATIONS.map(station => [station.station, new Map(Object.entries(station))]))
/**
 * The columns each place fills, the places in the order the ledger stands them
 * and the columns either service fills just after the first of the two.
 */
export const GROUPS: readonly Group[] = [...Map.groupBy(COLUMNS, column => column.filled!).values()]
  .map(columns => ({ columns, places: columns[0]!.places }))
  .toSorted((one, two) => rank(one) - rank(two))
/**
 * The values each column holds across every gauge, under the column's name.
 */
const VALUES: ReadonlyMap<string, Values> = new Map(COLUMNS.map(column => [column.name, tallied(column.name)]))

/**
 * The places a Filled From cell names, either the one place the whole cell
 * names, such as the vendor beside CO-OPS that `anchor` is set from, or the
 * pair it joins by `and`.
 */
function placesOf(filled: string): Place[] {
  const whole = CATALOG.places.find(place => place.filled === filled)
  return whole ? [whole] : filled.split(' and ').map(part => CATALOG.places.find(place => place.filled === part)!)
}

/**
 * Where a group of columns stands in the ledger, which is where the first place
 * filling it stands, a group filled from two places standing just after it.
 */
function rank(group: Group): number {
  return CATALOG.places.indexOf(group.places[0]!) + (group.places.length > 1 ? 0.5 : 0)
}

/**
 * How many of `stations` hold a value in the column `name`, out of how many
 * there are.
 */
const tally = (stations: readonly gauges.Station[], name: string): Tally => ({
  held : stations.filter(station => valueAt(station.station, name) !== null).length,
  of   : stations.length
})

/**
 * Counts what the column `name` holds across every gauge, each value beside
 * the gauges holding it and its hue.
 */
function tallied(name: string): Values {
  const { hues } = CATALOG
  const held     = Map.groupBy(ROWS.keys(), station => valueAt(station, name))
  const empty    = held.get(null)
  held.delete(null)
  const each     = held.size > hues.values.length
  const values: Value[] = each
    ? [{ hue: hues.values[0]!, stations: [...held.values()].flat(), value: 'held' }]
    : [...held].toSorted((one, two) => two[1].length - one[1].length).map(([value, stations], index) => ({
      hue      : name === 'anchor' ? hues.standing[value as 'false' | 'true'] : hues.values[index]!,
      stations : stations,
      value    : value
    }))
  return { each: each, values: empty ? [...values, { hue: hues.empty, stations: empty, value: null }] : values }
}

/**
 * Every value the column `name` holds at the place `station` stands, once
 * each, so a pier with two sensors names both.
 */
const valuesAt = (station: string, name: string): (string | null)[] =>
  [...new Set(siteOf(station).map(one => valueAt(one, name)))]

/**
 * Whether no gauge holds a value in the column `name`, which its chip draws
 * with a broken edge, as the map draws a gauge holding nothing.
 */
export const emptied = (name: string): boolean => heldBy(name) === 0

/**
 * Every column the place `filled` fills, alone or as one of the two places
 * either of which fills it.
 */
export const filledBy = (filled: string): Filled[] =>
  COLUMNS.filter(column => column.places.some(place => place.filled === filled))

/**
 * What the column `name` holds at the gauges standing where `station` stands,
 * as one reading, or `null` where every gauge there leaves it empty.
 */
export const heldAt = (station: string, name: string): string | null =>
  valuesAt(station, name).filter(value => value !== null).join(', ') || null

/**
 * How many of the gauges hold a value in the column `name`.
 */
export const heldBy = (name: string): number => tally(gauges.STATIONS, name).held

/**
 * Says which gauges hold a column, out of how many of the gauges the ERDDAP
 * lists hold it, `erddap`, and how many of the CO-OPS stations, `coops`.
 */
export function holders(erddap: Tally, coops: Tally): string {
  const all          = erddap.of + coops.of
  const coopsInWords = inWords(coops.of)
  if (erddap.held === erddap.of && coops.held === coops.of) return `Every one of the ${all} gauges holds it.`
  if (erddap.held === 0 && coops.held === 0) return `All ${all} gauges leave it empty.`
  if (erddap.held === 0) {
    return coops.held === coops.of
      ? `Only the ${coopsInWords} CO-OPS stations hold it.`
      : `Only ${inWords(coops.held)} of the ${coopsInWords} CO-OPS stations ${coops.held === 1 ? 'holds' : 'hold'} it.`
  }
  const first = erddap.held === erddap.of
    ? `All ${erddap.held} gauges the ERDDAP lists hold it`
    : `${erddap.held} of the ${erddap.of} gauges the ERDDAP lists hold it`
  if (coops.held === 0) return `${first}, and none of the ${coopsInWords} CO-OPS stations does.`
  if (coops.held === coops.of) return `${first}, and so do all ${coopsInWords} CO-OPS stations.`
  return `${first}, and so ${coops.held === 1 ? 'does' : 'do'} ${inWords(coops.held)} of the ${coopsInWords} CO-OPS stations.`
}

/**
 * Where among the values the column `name` holds sits the one the gauge
 * `station` holds, the empty value included.
 */
export const indexAt = (station: string, name: string): number =>
  valuesOf(name).values.findIndex(one => one.stations.includes(station))

/**
 * The place a gauge stands in, as the catalog names the town after the place,
 * or the place itself where the catalog names no town.
 */
export const placeOf = (station: string): string => {
  const names = gauges.namesOf(gauges.SITE_OF.get(station)![0]!)
  return names.locality ?? names.title
}

/**
 * Every gauge standing where `station` stands, so a pier with two sensors
 * stands out whole, and none where no gauge is named.
 */
export const siteOf = (station: string | null): string[] =>
  station === null ? [] : gauges.SITE_OF.get(station)!.map(one => one.station)

/**
 * What the column `name` holds at the gauge `station` alone, or `null` where
 * the gauge leaves it empty. Every row carries every column, so the cell is
 * always there to read.
 */
export function valueAt(station: string, name: string): string | null {
  const cell = ROWS.get(station)!.get(name) as Cell
  return cell === null ? null : String(cell)
}

/**
 * The values the column `name` holds, under every gauge holding each.
 */
export const valuesOf = (name: string): Values => VALUES.get(name)!

/**
 * Says which gauges hold the column `name`, as how many of the gauges the
 * ERDDAP lists hold it and how many of the CO-OPS stations.
 */
export const whoHolds = (name: string): string =>
  holders(tally(LISTED.get('ERDDAP')!, name), tally(LISTED.get('CO-OPS')!, name))
