/**
 * What slide 10 reads: where its drawing stands on the stage, the four cases
 * and the sheets that tell them, the cards that keep each case, and the
 * levels of the gauge's mark and of the sea as the cases turn.
 */
import * as gauges from '../../stage/gauges.ts'
import { SAID } from './casebook-said.ts'
import { sprung } from './eased.ts'
import { type Ease, EASE, steps } from './timeline.ts'

/**
 * The staff and the sea on the 1600 by 900 stage: the staff's post and board,
 * the sea bed, the water line's rest, a centimeter's height, where the gap's
 * dimension stands, the sea's left and right ends, and how many units a second
 * its swell runs west. The badge's box stays clear: nothing stands at x 1215
 * and y 670 or below.
 */
export const SCENE = {
  bed: 646,
  board: [658, 742],
  cm: 2.8,
  gap: 764,
  left: 560,
  post: 700,
  right: 1520,
  swell: 18,
  top: 270,
  water: 520
} as const

/**
 * A spring over a move's own length, held on its end from there: `sprung` at
 * `bounce`, with a spring as long as `share` of the move.
 */
export const springOver =
  (bounce: number, share: number = 1): Ease =>
  u =>
    u >= 1 ? 1 : sprung(u, 0, bounce, share)

/**
 * The spring a plain move settles on, which passes its end by under 1%.
 */
export const softSpring = springOver(0.16, 0.98)

/**
 * The left column's rows: the name, the figure's baseline, the unit, the
 * pictogram band, and SWOT's flag.
 */
export const COLUMN = { band: 482, flag: 608, figure: 382, name: 248, unit: 458 } as const

/**
 * The locator's tile and the row of cards along the foot.
 */
export const LOCATOR = { height: 140, width: 280, x: 1240, y: 230 } as const

/**
 * How far below its place the tile stands until the cover's words lift it.
 */
export const LOCATOR_DROP = 16

/**
 * The corners the locator's coast is fitted to.
 */
export const LOCATOR_VIEW = [
  { latitude: 44.25, longitude: -69.272 },
  { latitude: 44.406, longitude: -67.116 }
] as const
export const CARDS = { gap: 18, height: 44, margin: 4, top: 678, width: 156 } as const

/**
 * The four gauges the cases name, with where each stands, and NOAA's station
 * at Bar Harbor they are read against.
 */
export const PLACES = [
  { latitude: 44.154, longitude: -68.6629 },
  { latitude: 44.5131, longitude: -67.8558 },
  { latitude: 44.531, longitude: -67.595 },
  { latitude: 44.10536, longitude: -69.10987 }
] as const
export const BAR = gauges.BY_STATION.get('NWLON_8413320')!

/**
 * One sheet of the left column: the case's name, figure, and unit, and the
 * locator pin it rings, none for the cover and for processing.
 */
export interface Sheet {
  fig: string
  name: string
  pin?: number
  unit: string
}

export const SHEETS: readonly Sheet[] = [
  { fig: '4', name: 'THE CASEBOOK', unit: 'BIG MISSES' },
  { fig: '+79.8', name: 'STONINGTON', pin: 0, unit: 'CM ABOVE BAR HARBOR' },
  { fig: '+73.3', name: 'JORDAN’S PIER', pin: 1, unit: 'CM ABOVE BAR HARBOR' },
  { fig: '−39.3', name: 'JONESPORT', pin: 2, unit: 'CM STEP IN ONE DAY' },
  { fig: '0.292', name: 'LINDSEY BROOK', pin: 3, unit: 'CORRELATION' },
  { fig: '≤ 1.6', name: 'SWOT PROCESSING', unit: 'CM AT ANY GAUGE' },
  { fig: '+79.8', name: 'STONINGTON', pin: 0, unit: 'CM ABOVE BAR HARBOR' }
]

/**
 * The card each sheet keeps its figure on, none for the cover, and each
 * card's name and figure.
 */
export const ROW_OF = [-1, 0, 1, 2, 3, 4, 0] as const
export const ROWS = [
  { fig: '+79.8', name: 'STONINGTON' },
  { fig: '+73.3', name: 'JORDAN’S PIER' },
  { fig: '−39.3', name: 'JONESPORT' },
  { fig: '0.292', name: 'LINDSEY BROOK' },
  { fig: '≤ 1.6', name: 'PROCESSING' }
] as const

/**
 * The second each sheet turns in, the cover a beat after "four".
 */
export const OPEN = [
  SAID.four + 0.1,
  SAID.stonington,
  SAID.steady,
  SAID.jonesport,
  SAID.lindsey,
  SAID.processing,
  SAID.again
] as const

const { cm, water } = SCENE

/**
 * Where the mark stands for each of Stonington's and Jordan's Pier's gaps, and
 * the levels the gauge's drop and SWOT's jump end on at Jonesport.
 */
export const GAP = {
  drop: water + 39.3 * cm,
  jonesport: water - 40.2 * cm,
  jordan: water - 73.3 * cm,
  stonington: water - 79.8 * cm
} as const

/**
 * The gauge's mark and the sea's surface at `now`, each as the y it stands at.
 */
export function levels(now: number): { mark: number; sea: number } {
  return {
    mark: steps(now, water, [
      [SAID.n80 - 0.1, 1.3, GAP.stonington],
      [SAID.steady + 0.1, 1, GAP.jordan],
      [SAID.jonesport + 0.2, 0.8, water, EASE.inOut],
      [SAID.dropped, 0.9, GAP.drop],
      [SAID.again, 0.01, water],
      [SAID.again + 0.3, 1.2, GAP.stonington]
    ]),
    sea: steps(now, water, [
      [SAID.jump - 0.37, 1.1, GAP.jonesport, springOver(0.09)],
      [SAID.lindsey + 0.1, 1.1, SCENE.bed + 40, EASE.inOut],
      [SAID.processing + 0.3, 1.1, water]
    ])
  }
}
