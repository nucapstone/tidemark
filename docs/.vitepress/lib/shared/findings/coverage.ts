import { DEGREE } from '@tidemark/kit/drawing'
import { sum }    from 'd3-array'

import shipped                       from '../../rendered/schedule.json' with { type: 'json' }
import { SITE_OF }   from '../gauges/map/stations.ts'
import { footOf }    from '../schedule/passes.ts'
import * as schedule from '../schedule/schedule.ts'
import { TRACES, type Trace, keyOf } from './traces.ts'

export { REPEAT, SEARCHED, ZONE } from '../schedule/schedule.ts'

/**
 * Where a place sits across one pass: under a half swath, in the gap beneath
 * the satellite, or past the swath's outer edge.
 */
export type Zone = 'edge' | 'gap' | 'swath'

/**
 * One pass at one place, meaning its number, where the place sits across it,
 * its signed distance off the pass's nadir track in kilometers, negative on
 * the track's left, and how many of its passes pair there and how many of
 * those the screen keeps.
 */
export interface Cell {
  kept   : number
  km     : number
  number : number
  paired : number
  zone   : Zone
}

/**
 * One place with every pass that reaches it, meaning each pass whose nadir
 * track runs within 60 km of it and each pass that pairs there, west to east,
 * beside the stations standing there.
 */
export interface Lane {
  anchor   : boolean
  cells    : readonly Cell[]
  kept     : number
  place    : schedule.Place
  stations : readonly string[]
}

/**
 * Every pass number the schedule names, in order.
 */
export const NUMBERS: readonly number[] = [...schedule.PASSES.keys()].toSorted((one, other) => one - other)

/**
 * Every look the schedule dates, under the station it is due at.
 */
const LOOKED = new Map(shipped.gauges.map(gauge => [gauge.station, gauge.looks]))
/**
 * Every station a pass pairs at.
 */
const PAIRED = new Set(TRACES.map(trace => trace.station))

/**
 * The stations standing at `place` whose looks the schedule dates or whose
 * passes the comparison pairs.
 */
const stationsAt = (place: schedule.Place): string[] => (SITE_OF.get(place.station) ?? [])
  .map(one => one.station)
  .filter(station => LOOKED.has(station) || PAIRED.has(station))

/**
 * Finds the signed distance in kilometers from `place` to the nearest point
 * of the track of pass `number`, negative on the track's left as it flew,
 * measured on a plane tangent at the place.
 */
export function offTrack(place: schedule.Place, number: number): number {
  const pass       = schedule.PASSES.get(number)!
  const toKm       = schedule.RADIUS * DEGREE / 1000
  const cos        = Math.cos(place.latitude * DEGREE)
  const plane      = pass.track.map(([lon, lat]) =>
    [(lon - place.longitude) * cos * toKm, (lat - place.latitude) * toKm] as const)
  const [east, north] = footOf([0, 0], plane)
  const left       = Math.cos(pass.heading * DEGREE) * east - Math.sin(pass.heading * DEGREE) * north > 0
  return Math.hypot(east, north) * (left ? -1 : 1)
}

/**
 * Every place the catalog names from west to east that a pass reaches, each
 * with every pass that reaches it, its sensors' pairs counted together.
 */
export const LANES: readonly Lane[] = schedule.PLACES.flatMap(place => {
  const stations = stationsAt(place)
  const traces   = TRACES.filter(trace => stations.includes(trace.station))
  const byPass   = Map.groupBy(traces, trace => trace.pass)
  const cells    = NUMBERS.flatMap((number): Cell[] => {
    const side  = place.sides.find(one => one.pass_number === number)
    const pairs = byPass.get(number) ?? []
    if (!side && pairs.length === 0) return []
    return [{
      kept   : pairs.filter(one => !one.screened).length,
      km     : side ? side.cross_track_distance / 1000 : offTrack(place, number),
      number,
      paired : pairs.length,
      zone   : side ? (side.half_swath ? 'swath' : 'gap') : 'edge'
    }]
  })
  return cells.length === 0
    ? []
    : [{ anchor: place.kind !== 'target', cells, kept: traces.filter(one => !one.screened).length, place, stations }]
})

/**
 * A gauge's part in one cycle: paired where a pass the screen keeps pairs
 * there, missing where a look due there is one the fetched passes lack, held
 * where a look the fetched passes hold pairs nothing, and blank otherwise.
 */
export type State = 'blank' | 'held' | 'missing' | 'paired'

/**
 * One cycle of the orbit, meaning its number and start in milliseconds since
 * the Unix epoch, the passes paired in it and those the screen keeps, the
 * gauges they pair at, the looks due and those missing, each pass number's
 * part in it, and each gauge's state in it west to east beside its place's
 * title and the station the place is filed under.
 */
export interface Cycle {
  cycle   : number
  due     : number
  gauges  : readonly { name: string, place: string, state: State }[]
  kept    : number
  missing : number
  numbers : readonly { lost: boolean, number: number, paired: boolean }[]
  paired  : number
  start   : number
  stations: number
}

/**
 * Every look due, under the cycle it falls in, its pass, and its station.
 */
const LOOKS = shipped.gauges.flatMap(gauge => gauge.looks.map(look =>
  ({ cycle: schedule.cycleOf(look.time), number: look.pass_number, seen: look.seen, station: gauge.station })))

/**
 * Every station a look is due at or a pass pairs at, west to east, beside the
 * place's title and the station the place is filed under.
 */
const GAUGES = schedule.PLACES.flatMap(place =>
  stationsAt(place).map(station => ({ name: place.title, place: place.station, station })))

/**
 * The cycles the schedule dates, whose looks it counts.
 */
export const SCHEDULED = schedule.CYCLES.length

/**
 * Finds the state of `station` in `cycle`.
 */
function stateOf(station: string, cycle: number): State {
  if (TRACES.some(trace => trace.station === station && trace.cycle === cycle && !trace.screened)) return 'paired'
  const looks = LOOKS.filter(look => look.station === station && look.cycle === cycle)
  if (looks.some(look => !look.seen)) return 'missing'
  return looks.length > 0 ? 'held' : 'blank'
}

/**
 * Every cycle from the first to the last any pass pairs in, a cycle past
 * the schedule's last dated one mean repeat of the orbit after the one
 * before it.
 */
export const CYCLES: readonly Cycle[] = Array.from(
  { length: Math.max(SCHEDULED, ...TRACES.map(trace => trace.cycle)) },
  (_, index): Cycle => {
    const cycle  = index + 1
    const last   = schedule.CYCLES.at(-1)!
    const traces = TRACES.filter(trace => trace.cycle === cycle)
    const looks  = LOOKS.filter(look => look.cycle === cycle)
    const lost   = new Set(looks.filter(look => !look.seen).map(look => look.number))
    const paired = new Set(traces.map(trace => trace.pass))
    return {
      cycle,
      due      : looks.length,
      gauges   : GAUGES.map(({ name, place, station }) => ({ name, place, state: stateOf(station, cycle) })),
      kept     : traces.filter(trace => !trace.screened).length,
      missing  : looks.filter(look => !look.seen).length,
      numbers  : NUMBERS.map(number => ({ lost: lost.has(number), number, paired: paired.has(number) })),
      paired   : traces.length,
      start    : schedule.CYCLES[index]?.start ?? last.start + (cycle - last.cycle) * schedule.REPEAT,
      stations : new Set(traces.map(trace => trace.station)).size
    }
  }
)

/**
 * What became of one look due at a gauge: kept, or set aside by the screen,
 * where a pass pairs on it, missing where the fetched passes lack it, and
 * otherwise held with no pair, before the gauge's first pair, at a gauge no
 * pass ever pairs at, or after the first pair.
 */
export type Fate = 'before' | 'kept' | 'missing' | 'never' | 'screened' | 'unpaired'

/**
 * Every fate in the order the figure draws them: the looks reaching the
 * comparison, those lost at the gauge, and those lost at SWOT.
 */
export const FATES = ['kept', 'screened', 'before', 'never', 'unpaired', 'missing'] as const satisfies readonly Fate[]

/**
 * One place with the looks due there counted by fate across its sensors,
 * and the instant of its first pair in milliseconds since the Unix epoch,
 * or nothing where no pass pairs there.
 */
export interface Fated {
  fates : Readonly<Record<Fate, number>>
  first : number | null
  place : schedule.Place
}

/**
 * Finds the fate of `look` at a gauge whose passes `paired` holds by cycle
 * and pass, its first pair at `first`.
 */
function fateOf(look: schedule.Look, paired: ReadonlyMap<string, Trace>, first: number | null): Fate {
  if (!look.seen) return 'missing'
  const trace = paired.get(keyOf({ cycle: schedule.cycleOf(look.time) ?? 0, pass: look.pass_number }))
  if (trace) return trace.screened ? 'screened' : 'kept'
  if (first === null) return 'never'
  return look.time < first ? 'before' : 'unpaired'
}

/**
 * Every place a look is due at, west to east, each sensor's looks set by
 * the pairs at that sensor alone and counted with the others at the place.
 */
export const FATED: readonly Fated[] = schedule.PLACES.flatMap(place => {
  const fates  = Object.fromEntries(FATES.map(fate => [fate, 0])) as Record<Fate, number>
  const firsts = stationsAt(place).flatMap(station => {
    const traces = TRACES.filter(trace => trace.station === station)
    const first  = traces.length > 0 ? Math.min(...traces.map(trace => Date.parse(trace.time))) : null
    const paired = new Map(traces.map(trace => [keyOf(trace), trace]))
    for (const look of LOOKED.get(station) ?? []) fates[fateOf(look, paired, first)] += 1
    return first === null ? [] : [first]
  })
  return sum(FATES, fate => fates[fate]) === 0 ? [] : [{ fates, first: firsts.length > 0 ? Math.min(...firsts) : null, place }]
})

/**
 * The looks due across the network under each fate.
 */
export const FATE_TOTALS: Readonly<Record<Fate, number>> = Object.fromEntries(
  FATES.map(fate => [fate, sum(FATED, row => row.fates[fate])])
) as Record<Fate, number>

/**
 * Every look due across the network, two sensors at one place counted apart.
 */
export const DUE = sum(FATES, fate => FATE_TOTALS[fate])

/**
 * The squares each fate takes at ten looks a square, each fate's share rounded
 * down and the squares left over handed to the largest remainders, so the
 * squares sum to the rounded whole.
 */
export const SQUARES: Readonly<Record<Fate, number>> = (() => {
  const counts = Object.fromEntries(FATES.map(fate => [fate, Math.floor(FATE_TOTALS[fate] / 10)])) as Record<Fate, number>
  const left   = Math.round(DUE / 10) - sum(FATES, fate => counts[fate])
  for (const fate of FATES.toSorted((one, other) => FATE_TOTALS[other] % 10 - FATE_TOTALS[one] % 10).slice(0, left)) counts[fate] += 1
  return counts
})()
