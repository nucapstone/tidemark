import type { ColorName }                from '../palette.ts'
import type { SectionSlug }              from '../site/registries.ts'
import type { Along, Plate }             from '../drawing/schemas.ts'
import type { Box }                      from '../svg.ts'

/**
 * The window each section's drawing is cut to where it stands as a thumbnail
 * beside the front page's reading order, each three wide to two high.
 */
export type Crops = Readonly<Record<Extract<SectionSlug, 'related-work' | 'sources'>, Box>>

/**
 * The contours behind the front page, where a pair is the shallowest line's
 * value beside what each deeper line adds to it. The middle line rests `base`
 * of the way down, the water makes one turn every `period` milliseconds and is
 * redrawn at most `fps` times a second, a cap that falls between whole frames
 * at the common refresh rates so the water is redrawn on a steady beat, the
 * lines open over the first `run` windows a reader scrolls, and each window
 * scrolled carries a line through `carry` turns. No two `ripples` share a rate,
 * and one runs against the others, so the surface never repeats inside a turn.
 */
export interface Depths {
  apart   : number
  base    : number
  carry   : Along
  drift   : { height: number, lean: number, rate: number }
  fps     : number
  height  : number
  ink     : { fade: number, lead: Ink, rest: Ink }
  lag     : Along
  lines   : number
  opening : number
  period  : number
  rate    : Along
  ripples : readonly { height: number, speed: number, waves: number }[]
  run     : number
  span    : number
  step    : number
  stretch : Along
  sway    : { height: number, lean: number }
  swell   : Along
}

/**
 * The benchmark disk the team is stamped on, with the authors over the top of
 * its rim and the affiliation along its foot. Each author's name links across
 * a band from `link.inner` to `link.outer` about the middle over its whole span
 * of the rim, and draws its rule at `link.rule`. The cross stands `cross.y`
 * down with arms `cross.arm` long about a ring, and the wordmark stands
 * `mark.width` wide with its ink on the middle, where the ink sits `mark.ink`
 * down the file's own box. The address stands under the wordmark at `address`.
 */
export interface Disk extends Rim {
  address : { x: number, y: number }
  cross   : { arm: number, ring: number, y: number }
  link    : { inner: number, outer: number, rule: number }
  mark    : { ink: number, width: number }
}

/**
 * How one line is drawn, at an opacity and a width, in a palette color or a
 * role.
 */
export interface Ink {
  opacity : number
  stroke  : ColorName
  width   : number
}

/**
 * The capitals a rim is stamped in, at a font size of `size` in the mono face,
 * which sets every letter `advance` of that size wide, and `spacing` of it
 * apart.
 */
interface Letters {
  advance : number
  size    : number
  spacing : number
}

/**
 * A partner's disk, struck like the team's but smaller, with the partner's role
 * over the top of its rim and its place along the foot. The name at the middle
 * stands in lines `name.size` high and `name.leading` of a size apart, a name of
 * one line `name.solo` high, each line's baseline `name.drop` of its size below
 * where the line centers.
 */
export interface Partnered extends Rim {
  name : { drop: number, leading: number, size: number, solo: number }
}

/**
 * The rim a disk is struck with, on a square `size` across about its middle.
 * The face, the lip, and the inner ring each stand at their own radius. Its
 * lettering is stamped in `letters`, and the top line runs over a path of
 * `names.radius` reaching `names.span` degrees either side of the top, and the
 * foot's line runs under one of `foot.radius` reaching `foot.span` degrees
 * either side of the bottom, long enough that no glyph's middle leaves it,
 * since a glyph whose middle leaves its path is dropped. Both are centered
 * `centered` percent along their paths, because the spacing after the last
 * letter pulls centered text back. A dot of `dots.size` stands on
 * `dots.radius` at `dots.at` degrees either side of the top.
 */
export interface Rim {
  centered : number
  dots     : { at: number, radius: number, size: number }
  face     : number
  foot     : { radius: number, span: number }
  inner    : number
  letters  : Letters
  lip      : number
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
 * The staff the front page's sections stand on, read upward from its datum
 * beside its rail at `x`, where each step of `ladder` counts half lines of a
 * section's question, so a tick marks every half line and a longer one every
 * whole line.
 */
export interface Rungs {
  ladder : Plate['ladder']
  x      : number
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
export const DEPTHS: Depths = {
  apart   : 30,
  base    : 0.6,
  carry   : [1.5, -0.15],
  drift   : { height: 9, lean: 0.3, rate: 0.7 },
  fps     : 35,
  height  : 420,
  lag     : [0, 0.8],
  lines   : 5,
  opening : 14,
  period  : 24_000,
  rate    : [1, 0.07],
  run     : 1.6,
  span    : 1200,
  step    : 10,
  stretch : [1, 0.03],
  sway    : { height: 6, lean: 0.4 },
  swell   : [30, -1.3],

  ink: {
    fade : 0.025,
    lead : { opacity: 0.4, stroke: 'link', width: 2.4 },
    rest : { opacity: 0.26, stroke: 'toronto-pale', width: 1.3 }
  },

  ripples: [
    { height: 1, speed: 1, waves: 3.6 },
    { height: 0.45, speed: -0.62, waves: 6.1 },
    { height: 0.2, speed: 1.75, waves: 10.4 }
  ]
}
const LETTERS: Letters = { advance: 0.6, size: 10.5, spacing: 0.16 }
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
export const RUNGS: Rungs = {
  x      : 14,
  ladder : [
    { every: 1, mark: 'tick',     reach: 4 },
    { every: 2, mark: 'tick-mid', reach: 7 }
  ]
}
export const DISK: Disk = {
  address  : { x: 161, y: 193.8 },
  centered : 50.19,
  cross    : { arm: 16, ring: 3, y: 123.1 },
  dots     : { at: 98, radius: 120, size: 2 },
  face     : 148,
  foot     : { radius: 123.5, span: 85 },
  inner    : 100,
  letters  : LETTERS,
  link     : { inner: 111.6, outer: 128.6, rule: 113.2 },
  lip      : 140,
  mark     : { ink: 105.5, width: 160 },
  names    : { radius: 116.4, span: 110 },
  size     : 320
}
export const PARTNER: Partnered = {
  centered : 50,
  dots     : { at: 90, radius: 77, size: 2.2 },
  face     : 96,
  foot     : { radius: 80.5, span: 90 },
  inner    : 64,
  letters  : LETTERS,
  lip      : 90,
  name     : { drop: 0.34, leading: 1.16, size: 16, solo: 28 },
  names    : { radius: 73.5, span: 90 },
  size     : 200
}
