import stations from '../../../rendered/stations.json' with { type: 'json' }

import { type PaletteName, hued } from '../../identity/palette.ts'

export type Mark = (typeof KEY)[number]['mark']

type Standing = 'anchor' | 'target'

/**
 * A gauge's name without the state every gauge shares, beside the place that
 * name opens on and the town after it, where the catalog names one.
 */
export interface Names {
  locality : string | null
  name     : string
  title    : string
}

export interface Station {
  anchor    : boolean
  datum     : string | null
  latitude  : number
  longitude : number
  name      : string
  // The height of NAVD 88 above the station datum, where NOAA publishes the tie.
  navd88_stnd_m : number | null
  operator  : string
  retired   : string | null
  sensor    : string | null
  source    : string
  station   : string
  vendor    : string | null
}

export const STANDING: Readonly<Record<Standing, string>> = {
  anchor : 'Its vertical reference is already established, so the comparison '
         + 'holds it as an anchor.',
  target : 'Its sensor elevation is the number this project is after. Some targets have a GNSS survey '
         + 'to judge an estimate against.'
}
// No cast, so a column the render task stops writing fails to compile here.
export const STATIONS: readonly Station[] = stations
export const KEY                          = [
  { mark: 'anchor', name: 'Anchor' },
  { mark: 'target', name: 'Target' },
  { mark: 'retired', name: 'Retired' }
] as const

/**
 * Every gauge sharing one pin, which is every gauge the catalog lists at one
 * position under one name. Two sensors on one pier are one site, whereas two
 * gauges a kilometer apart are two, however near their pins fall. The three
 * facts are keyed as JSON rather than joined on a separator, so no station name
 * can spell out the key of another place.
 */
export const sites = (given: readonly Station[] = STATIONS): Station[][] =>
  [...Map.groupBy(given, station =>
    JSON.stringify([station.name, station.latitude, station.longitude])).values()]

/**
 * Every place a pin stands for, under each gauge standing there, so a pin for
 * two sensors on one pier carries both. It is built from `sites` as the module
 * loads, so it sits below that function.
 */
export const SITE_OF: ReadonlyMap<string, readonly Station[]> =
  new Map(sites().flatMap(site => site.map(one => [one.station, site] as const)))

export const standingOf = (station: Pick<Station, 'anchor'>): Standing => station.anchor ? 'anchor' : 'target'

/**
 * The tone a mark is painted in. A gauge NOAA has removed takes the anchor's,
 * since the catalog reads a removal date off the CO-OPS response and every
 * station it reads one for is an anchor.
 */
export const toneOf = (mark: Mark): Standing => mark === 'target' ? 'target' : 'anchor'

/**
 * The palette color a gauge of each standing takes, on its mark, on its row
 * in a key, on its card, and on a schedule widget's chips and rows alike.
 */
const HUES: Readonly<Record<Standing, PaletteName>> = { anchor: 'celadon', target: 'apricot' }

/**
 * The custom properties a part a gauge of `standing` tints takes, the hue of
 * its standing and the step of it words take.
 */
export const huedOf = (standing: Standing): ReturnType<typeof hued> => hued(HUES[standing])

/**
 * What the key calls a mark.
 */
export const nameOf = (mark: Mark): string => KEY.find(one => one.mark === mark)!.name

/**
 * Names a gauge without the state every gauge shares, split into the place the
 * name opens on and the town after it.
 */
export function namesOf(station: Pick<Station, 'name'>): Names {
  const name    = station.name.replace(/,\s*(?:ME|Maine)$/u, '')
  const [title] = name.split(', ') as [string]
  return { locality: name.slice(title.length + 2) || null, name, title }
}
