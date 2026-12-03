import { tv } from 'tailwind-variants/lite'

import type { Ridge }                      from '../../../lib/shared/findings/ridges.ts'
import { HUES, INK, QUIET, tint } from './ridging.ts'

/**
 * The parts of the figure: the figure's title and the heads of its groups in
 * the display capitals, a quiet caption, the one bar that stays at the top
 * with the figures of the gauge reached, and the sentence it opens on.
 */
export const PARTS = tv({
  slots: {
    bar     : 'sticky z-3 grid gap-10 rounded-6 border-l-3',
    cap     : 'caps whitespace-nowrap text-quiet',
    head    : 'flex flex-wrap items-baseline justify-between gap-x-12 gap-y-2 border-t-2 border-link pt-5',
    hint    : 'm-0 text-13 text-quiet',
    plate   : 'grid min-w-0 grid-cols-1 content-start gap-12 overflow-visible px-14 pt-12 pb-14',
    title   : 'm-0 min-w-0 font-numerals text-15 font-700 tracking-0.1 text-link uppercase',
    topic   : 'm-0 min-w-0 font-numerals text-17 font-700 tracking-0.06 text-link uppercase'
  }
})()

/**
 * The sentence naming what a ridge draws and how it reads.
 */
export const CAPTION = 'Each ridge piles a gauge’s passes by residual, every ridge as tall as the next, so a wide ridge marks a '
  + 'wide spread. A ridge wider than its scale is cut at the scale’s end.'
/**
 * What the bar says while no gauge is reached.
 */
export const HINT = 'Point at a gauge, tap it, or tab to it for its figures and place.'

/**
 * Where a layout sets its rows: the room beside a ridge for the figures' two
 * chips, the width of the names to its left, each row's height, how tall a
 * ridge's peak stands, and how far down its first ridge starts, in pixels,
 * beside the small map's size.
 */
interface Laid {
  readonly lift : number
  readonly map  : readonly [width: number, height: number]
  readonly name : number
  readonly room : number
  readonly row  : number
  readonly top  : number
}

export const LAYOUTS = {
  phone  : { lift: 28, map: [104, 76], name: 0, room: 0, row: 70, top: 62 },
  tablet : { lift: 44, map: [150, 92], name: 140, room: 168, row: 36, top: 46 }
} as const satisfies Record<string, Laid>

/**
 * The room a row gives its bias chip's right edge and its spread chip's, from
 * the card's right edge.
 */
export const CHIPS = { bias: 80, spread: 0 } as const
/**
 * The width from which the column takes the tablet's layout, in pixels.
 */
export const TABLET_FROM = 560
/**
 * What the pointed ridge does while a reader points at it: how high it lifts
 * off its line, how tall each ridge stands against its own height at rest by
 * the rows it stands from the pointed one, and the spring that carries them.
 */
export const MOVE = {
  damping : 0.5,
  hertz   : 2,
  lag     : 0.04,
  raise   : (phone: boolean): number => phone ? 3 : 10,
  tall    : (away: number, phone: boolean): number => away ? 0.24 : phone ? 1.08 : 1.24
} as const
export const FRONT_HERTZ = 3.4
/**
 * The wash of the bar while no gauge is reached and while one is, and of the
 * row of the gauge reached.
 */
export const WASH = { bar: tint('var(--tm-link)', 14), reached: tint(INK, 8), row: tint(INK, 7) } as const

/**
 * The paint one ridge takes: its outline, its middle half, the rest of it, and
 * the mark of its bias.
 */
export interface Tones {
  readonly bias   : string
  readonly line   : string
  readonly middle : string
  readonly rest   : string
}

const tonesOf = (hue: string, rest: number, middle: number, bias = INK): Tones =>
  ({ bias, line: hue, middle: tint(hue, middle), rest: tint(hue, rest) })

export const plainOf = (gauge: Ridge): Tones => tonesOf(HUES[gauge.anchor ? 'anchor' : 'target'], 18, 56)
export const HELD: Tones   = tonesOf(INK, 34, 76, 'var(--tm-raised)')
export const HOLLOW: Tones = { bias: QUIET, line: 'var(--tm-muted-shown)', middle: tint(QUIET, 18), rest: tint(QUIET, 2) }

/**
 * What every piece of the figure reads of the moment it is drawn at: the
 * layout, the gauge reached and the one ringed by the focus, the bar's key,
 * and the width the plate draws at.
 */
export interface Frame {
  readonly fade      : (what: string) => string
  readonly id        : string
  readonly is        : boolean
  readonly laid      : Laid
  readonly on        : Ridge | null
  readonly opened    : boolean
  readonly reachable : (gauge: Ridge) => Record<string, unknown>
  readonly ringed    : Ridge | null
  readonly still     : boolean
  readonly told      : Ridge | null
  readonly top       : number
  readonly toggleKey : () => void
  readonly wide      : number
}
