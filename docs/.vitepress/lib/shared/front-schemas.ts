import type { SectionSlug }  from './registries.ts'
import { PLATE, type Plate } from './schemas.ts'
import type { Box }          from './svg.ts'

/**
 * The window each section's drawing is cut to where it stands as a thumbnail
 * beside the front page's reading order, each three wide to two high.
 */
export type Crops = Readonly<Record<Extract<SectionSlug, 'related-work' | 'sources'>, Box>>

/**
 * The benchmark disk the team is stamped on, drawn on a square `size` across
 * about its middle. The face, the lip, and the inner ring each stand at their
 * own radius. The authors run over the top on a path of `names.radius` reaching
 * `names.span` degrees either side of the top, and the affiliation runs under
 * the foot on one of `foot.radius` reaching `foot.span` degrees either side of
 * the bottom, long enough that no glyph's middle leaves it, since a glyph whose
 * middle leaves its path is dropped. Both are centered `centered` percent along
 * their paths, because the spacing after the last letter pulls centered text
 * back. A dot of `dots.size` stands on `dots.radius` at `dots.at` degrees
 * either side of the top, the cross stands `cross.y` down with arms
 * `cross.arm` long about a ring, and the wordmark stands `mark.width` wide with
 * its ink on the middle, where the ink sits `mark.ink` down the file's own box.
 * The address stands under the wordmark at `address`.
 */
export interface Disk {
  address  : { x: number, y: number }
  centered : number
  cross    : { arm: number, ring: number, y: number }
  dots     : { at: number, radius: number, size: number }
  face     : number
  foot     : { radius: number, span: number }
  inner    : number
  lip      : number
  mark     : { ink: number, width: number }
  names    : { radius: number, span: number }
  size     : number
}

/**
 * The water behind the front page's reading order, which rises to a rung on a
 * spring damped by `damping` at `hertz`, so it sets off from rest, runs a
 * little past the rung, and settles. Its surface stands `head` below the top of
 * the layer it is drawn on, sampled every `step`, as the sum of `swells`. The
 * swells stand `rough.base` high and higher by `rough.gain` of the water's
 * speed, at most `rough.most` more, and the surface tilts by `tilt.gain` of its
 * acceleration, at most `tilt.most` either way. A second line runs
 * `under.drop` beneath the surface at `under.share` of its motion, `under.phase`
 * along its cycle. The water answers a pointer only once it has rested `dwell`
 * seconds on a rung, so a pointer crossing the rungs on its way to the plate
 * leaves the plate as it was.
 */
export interface Rise {
  damping : number
  dwell   : number
  head    : number
  hertz   : number
  rough   : { base: number, gain: number, most: number }
  step    : number
  swells  : readonly Swell[]
  tilt    : { gain: number, most: number }
  under   : { drop: number, phase: number, share: number }
}

/**
 * The staff the front page's sections stand on, read upward from its datum,
 * where each section's own rung reaches `rung` of the way from the rail to the
 * section's name, so it stops clear of the name at every width.
 */
export interface Rungs extends Plate {
  rung: number
}

/**
 * One swell on the reading order's water, running `length` from crest to crest
 * at `speed` cycles a second with its `share` of the height, `phase` along its
 * cycle.
 */
interface Swell {
  length : number
  phase  : number
  share  : number
  speed  : number
}

export const CROPS: Crops = {
  'related-work' : [240, 8, 600, 400],
  sources        : [0, 7, 720, 480]
}
export const DISK: Disk = {
  address  : { x: 161, y: 193.8 },
  centered : 50.19,
  cross    : { arm: 16, ring: 3, y: 123.1 },
  dots     : { at: 98, radius: 120, size: 2 },
  face     : 148,
  foot     : { radius: 123.5, span: 85 },
  inner    : 100,
  lip      : 140,
  mark     : { ink: 105.5, width: 160 },
  names    : { radius: 116.4, span: 110 },
  size     : 320
}
export const RISE: Rise = {
  damping : 0.72,
  dwell   : 0.15,
  head    : 12,
  hertz   : 0.9,
  rough   : { base: 1.4, gain: 0.012, most: 5 },
  step    : 6,
  tilt    : { gain: 0.0012, most: 5 },
  under   : { drop: 6, phase: 2.1, share: 0.6 },
  swells  : [
    { length: 180, phase: 0, share: 0.62, speed: 0.22 },
    { length: 97, phase: 1.3, share: 0.38, speed: -0.31 }
  ]
}
export const RUNGS: Rungs = { ...PLATE, rung: 0.6, staff: { foot: 0, top: 0, x: 14 } }
