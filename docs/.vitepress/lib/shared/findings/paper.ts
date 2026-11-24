import * as svg from '@tidemark/kit/drawing'
import { max }  from 'd3-array'

import * as predicted from './predicted.ts'

interface Band {
  readonly tall : number
  readonly top  : number
}

/**
 * Where each band of the paper stands, with the foot of the last and the height
 * of the whole drawing.
 */
interface Bands {
  readonly foot : number
  readonly less : Band
  readonly tall : number
  readonly tide : Band
  readonly wave : Band
}

/**
 * The paper at one hour of a station's tide, its gutters and its pen, where an
 * hour and a value in each band stand on it, and the most the tide's scale
 * reaches either side of zero.
 */
export interface Paper {
  readonly bands : Bands
  readonly hour  : number
  readonly left  : number
  readonly less  : (millimeters: number) => number
  readonly pen   : number
  readonly right : number
  readonly tall  : number
  readonly tide  : (centimeters: number) => number
  readonly wave  : (centimeters: number) => number
  readonly x     : (hour: number) => number
}

/**
 * The traces a paper draws, each a run of hours and the value there.
 */
export interface Traces {
  readonly less  : readonly svg.Point[]
  readonly tide  : readonly svg.Point[]
  readonly waves : readonly (readonly svg.Point[])[]
}

/**
 * The gutter a paper leaves its scale and its right edge, in pixels.
 */
const EDGES = { left: 34, right: 6 } as const
/**
 * The hours of paper in view, the share of them behind the pen, and how far
 * apart the traces are read.
 */
export const PAPER = { behind: 0.7, span: 60, step: 0.25 } as const

/**
 * Lays the bands out for a paper `compact` or not.
 */
function bandsOf(compact: boolean): Bands {
  const tide = { tall: compact ? 120 : 150, top: 34 }
  const wave = { tall: compact ? 64 : 76, top: tide.top + tide.tall + 38 }
  const less = { tall: 44, top: wave.top + wave.tall + 38 }
  const foot = less.top + less.tall + 4
  return { foot, less, tall: foot + 16, tide, wave }
}

/**
 * Where the fit's tide stands in its band by the millimeters it stands above
 * NOAA's, scaled to the most it ever stands at `station`.
 */
const lessAt = (station: string, { less }: Bands): (millimeters: number) => number =>
  scaled(less, 2, Math.max(2, Math.ceil(predicted.MONTHS[station]!.most / 4) * 4))

/**
 * Places a value in a band about its middle, `reach` standing `inset` pixels
 * inside the band's edge.
 */
const scaled = ({ tall, top }: Band, inset: number, reach: number) => (value: number): number =>
  top + tall / 2 - value / reach * (tall / 2 - inset)

/**
 * The hour the traces in view at `hour` are read from, held still between two
 * of the hours they are read at.
 */
export const fromOf = (hour: number): number =>
  Math.floor(hour / PAPER.step) * PAPER.step - PAPER.span * PAPER.behind

/**
 * How many pixels of a paper `width` pixels wide an hour takes.
 */
export const hourWide = (width: number): number => (width - EDGES.left - EDGES.right) / PAPER.span

/**
 * Where the line at the most the fit's tide ever stands above NOAA's at
 * `station` stands on a paper, from its top.
 */
export const mostAt = (compact: boolean, station: string): number =>
  lessAt(station, bandsOf(compact))(predicted.MONTHS[station]!.most)

/**
 * Lays the paper out `width` pixels wide at `hour`, each band scaled to the
 * most `station` ever reaches in it, so no band rescales as the clock turns.
 */
export function paperOf(compact: boolean, hour: number, station: string, width: number): Paper {
  const bands         = bandsOf(compact)
  const [left, right] = [EDGES.left, width - EDGES.right]
  const pen           = svg.lerp(left, right, PAPER.behind)
  const tall          = predicted.MONTHS[station]!.range / 2 + 8
  const most          = max(predicted.checksAt(station), check => check.noaa_amplitude)! + 2
  return {
    bands : bands,
    hour  : hour,
    left  : left,
    less  : lessAt(station, bands),
    pen   : pen,
    right : right,
    tall  : tall,
    tide  : scaled(bands.tide, 4, tall),
    wave  : scaled(bands.wave, 3, most),
    x     : each => pen + (each - hour) * hourWide(width)
  }
}

/**
 * The run of `trace` behind the pen and the run ahead of it, each point's
 * height read from `y` and each run ending at the paper's edges.
 */
export function runOf(
  trace : readonly svg.Point[],
  paper : Paper,
  y     : (value: number) => number
): { ahead: string, behind: string } {
  const { hour, left, right, x } = paper

  const drawn = (keeps: (each: number) => boolean): string => svg.trail(trace
    .filter(([each]) => keeps(each))
    .map(([each, value]) => [svg.clamp(x(each), left, right), y(value)]))
  return {
    ahead  : drawn(each => each >= hour - PAPER.step),
    behind : drawn(each => each <= hour + PAPER.step)
  }
}

/**
 * The figures the tide's scale marks on a paper reaching `tall` centimeters
 * either side of zero.
 */
export function scaleOf(tall: number): number[] {
  const reach = tall > 200 ? 200 : 100
  return [-reach, 0, reach].filter(each => Math.abs(each) < tall)
}

/**
 * The traces of `station` over the paper in view from the hour `from`.
 */
export function tracesOf(from: number, station: string): Traces {
  const { span, step } = PAPER
  const trace          = (at: (each: number) => number): svg.Point[] =>
    svg.sampled(from - step, from + span + step, step, at)
  return {
    less  : trace(each => predicted.missAt(each, station)),
    tide  : trace(each => predicted.tideAt(each, station)),
    waves : predicted.checksAt(station).map(check => trace(each => predicted.heightOf(check, each)))
  }
}
