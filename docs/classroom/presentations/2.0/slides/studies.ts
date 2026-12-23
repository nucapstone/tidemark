/**
 * What slide 4 draws from: the globe's poses and the orbit's passes, the
 * studies' sites, and the ledger's entries with the moments each is spoken.
 */
import type { Point } from '@tidemark/kit/drawing'

import type { Recording } from './timeline.ts'

/**
 * A pose of the globe: the longitude and latitude at its center and its zoom.
 */
export interface View {
  lat: number
  lon: number
  z: number
}

/**
 * The seconds after a beat begins at which each spoken moment of the slide
 * falls, by the beat it falls in.
 */
export const MOMENTS = {
  alt: [3, 1.18],
  buoys: [1, 4.66],
  bass: [1, 0],
  checked: [0, 0.54],
  coast: [2, 0.98],
  fan: [2, 0],
  gap: [4, 4.16],
  hay: [1, 1.14],
  jumps: [3, 2.48],
  konst: [2, 6.58],
  level: [4, 2.46],
  low: [1, 3.1],
  neu: [4, 2.14],
  noaa: [2, 4.64],
  none: [4, 0],
  ray: [3, 0],
  scratch: [4, 2.98],
  spread: [1, 7.28]
} as const
export type Moment = keyof typeof MOMENTS

/**
 * The seconds the slide draws on for after its voice ends, until the change
 * into the next slide begins.
 */
export const REST = 0.9
/**
 * The take's beats: the second each opens at and the second it ends, the last
 * one's rest included.
 */
export const TAKE: Recording = { starts: [0, 3.66, 13.58, 23.14, 28.98], total: 34.62 + REST }
/**
 * The slide on the recorded talk, in seconds of the talk after the change into
 * the slide ends: the second each beat's moments are counted from, the second of
 * the opening that the change carries in, which the slide holds until the talk
 * passes it, where the talk's player puts each of the take's beat openings, the
 * end of its voice, and the end of its rest, and the moments spoken apart from
 * their beats.
 */
export const TALK: {
  beats: readonly number[]
  held: number
  pace: readonly number[]
  said: Partial<Record<Moment, number>>
} = {
  beats: [0, 3.566, 13.5, 22.761, 28.31],
  held: 1.8,
  pace: [0, 3.59, 13.5, 22.83, 28.36, 33.75, 33.75 + REST],
  said: { gap: 32.24, none: 28.518 }
}
/**
 * How long each turn of the globe takes on the recorded talk.
 */
export const TURN = 2.2
/**
 * The seconds each turn of the globe opens before its study is named on the
 * recorded talk, one per turn. A deck stepped by beats opens each turn with its
 * beat and shortens it by as much, so it lands at the same second.
 */
export const LEADS = [0.6, 0.4, 0.3, 0.1] as const
/**
 * The seconds before a turn of the globe opens, on the recorded talk, over
 * which SWOT, the first beat's orbit, and the ring round the last place fade.
 */
export const EVE = { craft: 0.35, orbit: 0.25, ring: 0.3 } as const
/**
 * The view each beat's turn of the globe lands on.
 */
export const VIEWS: readonly View[] = [
  { lat: 18, lon: -20, z: 1 },
  { lat: -39, lon: 146.2, z: 3 },
  { lat: 37.5, lon: -74, z: 2.2 },
  { lat: 26, lon: -42, z: 1 },
  { lat: 42.5, lon: -69.5, z: 2.4 }
]
/**
 * The globe's center and radius, SWOT's inclination and the orbit's height in
 * the globe's radii.
 */
export const GLOBE = { cx: 500, cy: 512, r: 300 } as const
export const INCLINATION = (77.6 * Math.PI) / 180
export const ALTITUDE = 1.1
/**
 * The ledger's left, width, and top, and the height of an entry shut, open, and
 * the gap between, and the margin round an open entry's ink.
 */
export const LEDGER = { gap: 10, margin: 28, open: 196, row: 52, top: 208, width: 640, x: 880 } as const
/**
 * Where the instrument lands in an entry's header.
 */
export const HEADER = { x: LEDGER.x + 40, y: 38 } as const
/**
 * The studies' sites: Hay's four buoys in Bass Strait, Fan's eleven NOAA
 * stations on the East Coast, the gauges Ray checked on both shores of the
 * Atlantic and beyond, and Maine's new gauge, each as longitude and latitude.
 */
export const HAY: readonly Point[] = [
  [144.7, -39.1],
  [146, -39.5],
  [147.3, -39.2],
  [146.5, -40.3]
]
export const FAN: readonly Point[] = [
  [-67, 44.9],
  [-70.25, 43.66],
  [-71.05, 42.35],
  [-71.33, 41.5],
  [-74.01, 40.7],
  [-74.42, 39.36],
  [-75.12, 38.78],
  [-76.33, 36.95],
  [-77.95, 34.23],
  [-79.92, 32.78],
  [-81.47, 30.67]
]
export const RAY: readonly Point[] = [
  [-157.9, 21.3],
  [-122.5, 37.8],
  [-122.3, 47.6],
  [-94.8, 29.3],
  [-81.8, 24.55],
  [-4.5, 48.4],
  [-5.5, 50.1],
  [18, 59.3],
  [-16.9, 28.5],
  [18.4, -33.9],
  [-71.6, -33],
  [-38.5, -12.9],
  [-61.5, 10.6],
  [-8.6, 41.1],
  [-52.7, 47.6],
  [-64.8, 32.4]
]
export const MAINE: Point = [-69.1, 44.1]
/**
 * The place each study's focus ring rings, and its radius, the Atlantic's
 * study ringing the whole globe instead.
 */
export const FOCUS = [{ at: [146, -39.6], r: 62 }, { at: [-74.3, 37.8], r: 110 }, null, { at: MAINE, r: 44 }] as const
/**
 * The pass of each view: the moment it crosses its place, the seconds after
 * that moment the crossing falls, the place, and the pace along the orbit in
 * radians a second.
 */
export const PASSES = [
  { after: 0.85, at: [-28, 8], pace: 0.32, when: 'checked' },
  { after: 0.7, at: [146, -39.6], pace: 0.1, when: 'buoys' },
  { after: 0, at: [-74.3, 37.8], pace: 0.13, when: 'coast' },
  { after: 0, at: [-42, 26], pace: 0.28, when: 'alt' },
  { after: 0, at: MAINE, pace: 0.12, when: 'level' }
] as const
/**
 * Each study's ledger entry: who and when, the figure and the note it opens
 * on and the moments they are spoken, and the plot beside them.
 */
export const STUDIES = [
  {
    fig: 'About 1 cm',
    figAt: 'low',
    glyph: 'buoy',
    note: 'on average; 3.3 cm spread',
    noteAt: 'spread',
    plot: 'hay',
    who: 'HAY ET AL. · 2025'
  },
  {
    fig: 'A constant',
    figAt: 'konst',
    glyph: 'station',
    note: 'of its own, per gauge',
    noteAt: 'konst',
    plot: 'fan',
    who: 'FAN ET AL. · 2026'
  },
  {
    fig: '1 cm to 1 dm',
    figAt: 'jumps',
    glyph: 'staff',
    note: 'steps in reference levels',
    noteAt: 'jumps',
    plot: 'ray',
    who: 'RAY ET AL. · 2023'
  },
  {
    fig: 'From orbit',
    figAt: 'scratch',
    glyph: 'pier',
    note: 'the gap we set out to fill',
    noteAt: 'gap',
    plot: 'ours',
    who: 'OURS · 2026'
  }
] as const
/**
 * The moment each entry opens as, and where each instrument lifts off the
 * globe.
 */
export const OPENS = ['bass', 'fan', 'ray', 'none'] as const
export const LIFTS: readonly Point[] = [[146, -39.6], [-74.3, 37.8], RAY[8]!, MAINE]
