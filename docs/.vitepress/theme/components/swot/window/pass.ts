import { DEGREE, distance, range } from '@tidemark/kit/drawing'

import { PASSES, PLACES, RADIUS, SWATH } from '../../../../lib/shared/schedule/schedule.ts'

/**
 * What the page and the package say of the search, written out here, each
 * under where it stands: `Variant.SPACING` for the 2 km, `reach-m` for the
 * 50 km, `Reach.scanned` for the 75 km, and the page's Finding the Window for
 * pass 285, the 52 km, the half swath's roughly 64 km, and the two sizes read.
 */
export const SEARCH = {
  moved   : { pass: 285 },
  near    : 52,
  outer   : 64,
  read    : { found: 0.2, whole: 2.3 },
  reach   : 50,
  spacing : 2,
  widest  : 75
} as const

/** Where a line's middle pixel can stand and still count: the reach, the 2 km, and the widest distance. */
const WIDENED = SEARCH.reach + SEARCH.spacing + SEARCH.widest
/** The inner edge of each half swath, in kilometers off the track. */
export const INNER = SWATH.inner / 1000
/** The middle pixel of a half swath, in kilometers off the track. */
export const MIDDLE = (INNER + SEARCH.outer) / 2

/** The pass the search runs on, and the kilometers a degree of arc spans. */
export const PASS  = PASSES.get(SEARCH.moved.pass)!
export const TO_KM = RADIUS * DEGREE / 1000
const [LON0, LAT0] = PASS.track[0]!
const [ALONG_X, ALONG_Y] = [Math.sin(PASS.heading * DEGREE), Math.cos(PASS.heading * DEGREE)]

/**
 * How far along the pass's track a position stands, in kilometers from where
 * the schedule's track opens.
 */
const alongOf = (longitude: number, latitude: number): number =>
  (longitude - LON0) * Math.cos((latitude + LAT0) / 2 * DEGREE) * TO_KM * ALONG_X + (latitude - LAT0) * TO_KM * ALONG_Y

/**
 * One place at its real position on the pass, as how far along the track and
 * how far off it, negative on its left, in kilometers.
 */
export interface Gauge {
  across : number
  along  : number
  name   : string
}

/** Every place the pass runs within 60 km of, as the schedule holds it. */
export const GAUGES: readonly Gauge[] = PLACES.flatMap(place => {
  const side = place.sides.find(one => one.pass_number === SEARCH.moved.pass)
  return side
    ? [{ across: side.cross_track_distance / 1000, along: alongOf(place.longitude, place.latitude), name: place.title }]
    : []
})

const near = (along: number, across: number, within: number): boolean =>
  GAUGES.some(gauge => distance([gauge.along, gauge.across], [along, across]) <= within)

/** Every position's distance along the track on the 2 km of the positions read, in the drawn stretch. */
const VIEW = { from: 40, to: 450 } as const

/** The probes of the first read, one every 2 km along the drawn stretch, and the stretch they span. */
export const PROBES = range(VIEW.from, VIEW.to, SEARCH.spacing)
export const STRETCH = { from: PROBES[0]!, to: PROBES.at(-1)! } as const

/** Whether a line's middle pixel counts on either half swath. */
export const counted = (along: number): boolean =>
  near(along, MIDDLE, WIDENED) || near(along, -MIDDLE, WIDENED)

const found = PROBES.filter(along => counted(along))

/** The run of lines the middle pixel finds, in kilometers along the track. */
export const RUN = { from: found[0]!, to: found.at(-1)! } as const

const ACROSS = range(INNER, SEARCH.outer, SEARCH.spacing)
const within = PROBES.filter(along => along >= RUN.from && along <= RUN.to)
  .filter(along => ACROSS.some(across => near(along, across, SEARCH.near) || near(along, -across, SEARCH.near)))

const pixels = (side: 1 | -1): number[] => ACROSS.filter(across =>
  within.some(along => near(along, side * across, SEARCH.near)))

/**
 * The window the second read finds, one stride past the first and the last
 * position within 52 km of a gauge on each side.
 */
export const WINDOW = {
  from  : within[0]! - SEARCH.spacing,
  left  : Math.max(...pixels(-1)) + SEARCH.spacing,
  right : Math.max(...pixels(1)) + SEARCH.spacing,
  to    : within.at(-1)! + SEARCH.spacing
} as const
