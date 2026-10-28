/**
 * Every gauge the station catalog carries as the stage draws it, beside what
 * the pass schedule holds for it and the network it belongs to, and a gauge's
 * dot as the site's cycle draws it.
 */
import schedule from '../../../.vitepress/lib/rendered/schedule.json' with { type: 'json' }

import * as svg       from '../../../.vitepress/lib/shared/drawing/svg.ts'
import { dot, gapAt } from '../../../.vitepress/lib/shared/front/cycle/marks.ts'
import { SETTLING }   from '../../../.vitepress/lib/shared/front/cycle/schemas.ts'
import * as stations  from '../../../.vitepress/lib/shared/gauges/map/stations.ts'

/**
 * One gauge as the stage draws it: the catalog's station beside the network it
 * belongs to, how many passes the schedule holds over it, and the numbers of
 * the passes whose half swaths cover it.
 */
export interface Gauge extends stations.Station {
  network : Network
  numbers : readonly number[]
  passes  : number
}

/**
 * Anything that stands at a place, by its latitude and longitude.
 */
export type Located = Pick<stations.Station, 'latitude' | 'longitude'>

/**
 * The network a gauge belongs to: NOAA's stations, the USGS gauges, or the
 * low-cost gauges the other operators run.
 */
type Network = 'lowcost' | 'noaa' | 'usgs'

const MARKS = SETTLING.marks
/**
 * What the pass schedule holds for each station.
 */
const SCHEDULED = new Map(schedule.gauges.map(one => [one.station, one]))
/**
 * Every gauge the catalog carries, beside what the schedule holds for it.
 */
export const GAUGES: readonly Gauge[] = stations.STATIONS.map(station => {
  const seen = SCHEDULED.get(station.station)
  return Object.assign({
    network : station.vendor === null ? 'noaa' : station.vendor === 'USGS' ? 'usgs' : 'lowcost',
    numbers : seen?.pass_numbers ?? [],
    passes  : seen?.passes ?? 0
  } as const, station)
})
/**
 * Every gauge still reading, which every map but the opening's history draws.
 */
export const ACTIVE = GAUGES.filter(gauge => !gauge.retired)
/**
 * A gauge by its station's id.
 */
export const BY_STATION: ReadonlyMap<string, Gauge> = new Map(GAUGES.map(gauge => [gauge.station, gauge]))
/**
 * The gauges no pass's half swath covers.
 */
export const IN_GAP = GAUGES.filter(gauge => gauge.passes === 0)
/**
 * The low-cost gauges still reading, each a target whose sensor elevation the
 * comparison is after.
 */
export const LOWCOST = ACTIVE.filter(gauge => !gauge.anchor)
export const NOAA    = ACTIVE.filter(gauge => gauge.network === 'noaa')
export const USGS    = ACTIVE.filter(gauge => gauge.network === 'usgs')

/**
 * A gauge's dot from the site's cycle, `r` across with the cycle's own stroke,
 * filled for an anchor, open for a target, dashed for a retired gauge, and
 * inside the cycle's dashed halo where no pass covers it.
 */
export function gaugeDot(
  at      : svg.Point,
  station : Gauge,
  parent  : Element,
  r = 6,
  kind    : stations.Mark = station.retired ? 'retired' : station.anchor ? 'anchor' : 'target'
): SVGGElement {
  const group = svg.node('g', { class: 'gauge' }, parent)
  if (!station.retired && station.passes === 0) svg.inserted(gapAt(at, r * MARKS.gap / MARKS.dot), group)
  svg.inserted(dot(kind, at, r), group)
  return group
}
