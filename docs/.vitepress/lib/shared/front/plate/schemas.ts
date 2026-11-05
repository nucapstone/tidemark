import values from '@tidemark/kit/manifest.json' with { type: 'json' }

import type { Plate }             from '../../drawing/schemas.ts'
import { SECTIONS, type Section } from '../../site/registries.ts'

/**
 * Each section's plate, under its slug.
 */
export type Plates = Readonly<Record<SoundedSlug, SectionPlate>>

/**
 * How long a page takes to read, a minute for every `rate` of its words. The
 * rate is the average silent reading rate of adults reading nonfiction in
 * English, 238 words a minute, which Brysbaert (2019) found across 190
 * studies, doi 10.1016/j.jml.2019.104047.
 */
export interface Reading {
  rate: number
}

/**
 * The water behind the front page's First Soundings, which rises to a rung on a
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
 * One page of a section as the plate names it, by its title, its address, and
 * the minutes it takes to read.
 */
export interface SectionPage {
  link    : string
  minutes : number
  title   : string
}

/**
 * What the window shows of one section, meaning the page its rung opens on and
 * the section's other pages but its overview.
 */
export interface SectionPlate {
  opener : SectionPage
  others : readonly SectionPage[]
}

/**
 * A section First Soundings stands on its staff.
 */
export type Sounded = Extract<Section, { slug: SoundedSlug }>

/**
 * The slug of a section First Soundings stands on its staff.
 */
export type SoundedSlug = (typeof SOUNDED)[number]

/**
 * One swell on First Soundings' water, running `length` from crest to crest
 * at `speed` cycles a second with its `share` of the height, `phase` along its
 * cycle.
 */
interface Swell {
  length : number
  phase  : number
  share  : number
  speed  : number
}

export const READING: Reading = { rate: 238 }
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
/**
 * The width query under which First Soundings sets its window beneath the
 * staff rather than beside it.
 */
export const STACKED = values.below[60]
/**
 * The sections a new reader takes first, which First Soundings stands on its
 * staff.
 */
export const SOUNDED = ['background', 'data', 'methods', 'reproduce'] as const satisfies readonly Section['slug'][]
/**
 * Each section First Soundings stands on its staff, in the order the site
 * registers the sections.
 */
export const SOUNDINGS: readonly Sounded[] = SECTIONS.filter((section): section is Sounded =>
  SOUNDED.some(slug => slug === section.slug))
