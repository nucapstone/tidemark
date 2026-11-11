import type { Offering } from '@tidemark/kit/controls'
import type * as svg     from '@tidemark/kit/drawing'

import * as coast           from '../../../lib/shared/gauges/map/coast.ts'
import { SITE_OF, STATIONS } from '../../../lib/shared/gauges/map/stations.ts'
import { offered }          from '../../shared/places.ts'
import { GAUGES }           from './reading.ts'

/**
 * The heading a gathering of the schedule's picker takes here, naming a pass
 * number as a track and the places no track covers as near one, since a
 * pass's samples still reach within the search radius there.
 */
const headed = (given: string): string => {
  const count = /^Covered by (\d+) pass/v.exec(given)?.[1]
  return count ? `On ${count} ${count === '1' ? 'track' : 'tracks'}` : 'Near a track'
}

/**
 * Every gauge the page holds a pass at, gathered as the schedule's picker
 * gathers them, a place with two sensors offering each by its sensor.
 */
export const GROUPS: readonly Offering[] = offered()
  .map(({ label, options }) => ({
    label   : headed(label),
    options : options.flatMap(option => {
      const held = (SITE_OF.get(option.key) ?? []).filter(one => GAUGES.has(one.station))
      return held.map(one => {
        const named = (name: string): string => held.length > 1 ? `${name}, ${one.sensor ?? one.vendor}` : name
        return { detail: option.detail ?? headed(label), hue: option.hue, key: one.station, label: named(option.label), mark: option.mark, prompt: option.prompt, title: named(option.title ?? option.label) }
      })
    })
  }))
  .filter(group => group.options.length > 0)

/**
 * The name the picker gives the gauge keyed `station`.
 */
export const nameOf = (station: string): string =>
  GROUPS.flatMap(group => group.options).find(option => option.key === station)?.title ?? station

/**
 * The short names the map's tags give the gauges whose full name runs long,
 * where the part before the first comma is not already the short one.
 */
const SHORT: Readonly<Record<string, string>> = {
  Greenstream_tide_ME_BKS                : 'Bucksport',
  Greenstream_tide_ME_BRB                : 'Arrowsic',
  Hohonu_tide_Bath_ME                    : 'Bath',
  Hohonu_tide_Boothbay_Harbor_ME         : 'Boothbay Harbor',
  Hohonu_tide_Cape_Neddick_River_York_ME : 'Cape Neddick',
  Hohonu_tide_East_Boothbay_ME           : 'East Boothbay',
  Hohonu_tide_Jordans_Pier_ME            : 'Milbridge',
  Hohonu_tide_ME_JON                     : 'Jonesport',
  Hohonu_tide_Machias_radar              : 'Machias radar',
  Hohonu_tide_Machias_ultrasonic         : 'Machias sonic',
  NWLON_8411060                          : 'Cutler',
  USGS_tide_Augusta_ME                   : 'Augusta',
  USGS_tide_Gardiner_ME                  : 'Gardiner',
  USGS_tide_Hallowell_ME                 : 'Hallowell',
  USGS_tide_Saco_ME                      : 'Camp Ellis',
  brown_tide_ME_RPL                      : 'Public Landing'
}

/**
 * Each gauge's place in the catalog, by its key.
 */
const AT = new Map(STATIONS.map(station => [station.station, station]))

/**
 * One gauge the map offers: its key, the name the picker gives it, and its
 * short name.
 */
export interface Shore {
  key   : string
  short : string
  title : string
}

/**
 * Every gauge the picker offers, west to east along the coast.
 */
export const COAST: readonly Shore[] = GROUPS
  .flatMap(group => group.options)
  .toSorted((one, other) => AT.get(one.key)!.longitude - AT.get(other.key)!.longitude)
  .map(option => ({ key: option.key, short: SHORT[option.key] ?? option.label.split(', ')[0]!, title: option.title ?? option.label }))

/**
 * Where the gauge keyed `key` stands along the coast, west first.
 */
export const placeOf = (key: string): number => Math.max(0, COAST.findIndex(one => one.key === key))

/**
 * The coast as a map `width` by `height` pixels, fitted to the gauges the
 * picker offers through the gauge map's own projection, `margin` pixels in
 * from its edges: the shore's outline, where each gauge stands on it, and how
 * far down the map the shore's northern edge stands, the land reaching past it
 * on a map taller than the shore.
 */
export function inset(width: number, height: number, margin: number): { at: svg.Point[], north: number, shore: string } {
  const placed = COAST.map(one => AT.get(one.key)!)
  const { place, trace } = coast.mapping(placed, { height, margin, width })
  const top = Math.max(...coast.COASTLINE.flat().map(([, latitude]) => latitude))
  return { at: placed.map(place), north: place({ latitude: top, longitude: placed[0]!.longitude })[1], shore: trace(coast.SHORE) }
}
