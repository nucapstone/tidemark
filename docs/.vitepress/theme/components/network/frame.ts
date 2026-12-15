import * as svg from '@tidemark/kit/drawing'

import * as datums from '../../../lib/shared/network/datums.ts'

/**
 * Where the drawing's tide stands: the foot of its plot and the right edge of
 * its tide, its first hour and the hours it runs, the meters at its foot and
 * its top, and its scales.
 */
export interface Frame {
  readonly base  : number
  readonly foot  : number
  readonly right : number
  readonly span  : number
  readonly start : number
  readonly top   : number
  readonly x     : (hour: number) => number
  readonly y     : (meters: number) => number
}

/**
 * How the drawing sets out at one width: the lunar days its tide runs, how far
 * past the tide bar 1 stands and how far past bar 1 the stack stands, half a
 * bar's width, the room the bars take on the right, the class sizing the
 * three heights, the drawing's height, and the room above its plot.
 */
export interface Layout {
  readonly days   : number
  readonly first  : number
  readonly gap    : number
  readonly half   : number
  readonly margin : (across: number) => number
  readonly pin    : string
  readonly tall   : number
  readonly top    : number
}

/**
 * The layout the figure sets out at: a phone's column, a tablet's, or a
 * desktop's.
 */
export type Tier = 'mid' | 'narrow' | 'wide'

/**
 * The plot's room on the left for the scale's numerals and beneath it for the
 * days' names, in pixels, and the meters the scale reaches past the highest
 * and lowest water.
 */
export const EDGES = { bottom: 26, left: 34, room: 0.3 } as const
/**
 * The widths a figure takes its layouts from inside its plate, the tablet's
 * from `mid` and the desktop's from `wide`, and the narrowest it sets anything
 * out at.
 */
export const FITS = { least: 280, mid: 530, wide: 820 } as const
/**
 * How the drawing sets out at each layout, the bars standing in the right
 * three tenths of a phone's drawing and in a fixed room otherwise.
 */
export const LAYOUTS: Readonly<Record<Tier, Layout>> = {
  mid: { days: 2, first: 40, gap: 80, half: 9, margin: () => 225, pin: 'text-17', tall: 352, top: 66 },

  narrow: {
    days   : 1.5,
    first  : 26,
    gap    : 30,
    half   : 7,
    margin : across => Math.round(across * 0.3),
    pin    : 'text-20',
    tall   : 340,
    top    : 84
  },

  wide: { days: 2, first: 50, gap: 95, half: 9, margin: () => 260, pin: 'text-19', tall: 392, top: 66 }
}

/**
 * The frame of the tide at `sea` in a drawing `across` pixels wide, set out as
 * `layout` sets it, from five hours before the first lunar day's high water.
 */
export function frameOf(sea: datums.Sea, across: number, layout: Layout): Frame {
  const start = datums.peakIn(sea, datums.LUNAR) - 5
  const span  = layout.days * datums.LUNAR
  const right = across - layout.margin(across)
  const base  = layout.tall - EDGES.bottom
  const top   = sea.high + sea.below + EDGES.room
  const foot  = Math.min(sea.low, -sea.below) - EDGES.room
  return {
    base, foot, right, span, start, top,
    x : hour => svg.lerp(EDGES.left, right, (hour - start) / span),
    y : meters => svg.lerp(base, layout.top, (meters - foot) / (top - foot))
  }
}

/**
 * The whole meters the scale numbers.
 */
export const metersOf = (frame: Frame): number[] => svg.range(Math.ceil(frame.foot), Math.floor(frame.top), 1)

/**
 * A whole number of meters as the scale writes it, its sign set apart.
 */
export const tickOf = (value: number): string => value === 0 ? '0' : `${value > 0 ? '+' : '−'}${Math.abs(value)}`

/**
 * The layout a drawing `across` pixels wide sets out at.
 */
export const tierOf = (across: number): Tier =>
  across < FITS.mid ? 'narrow' : across < FITS.wide ? 'mid' : 'wide'
