import * as svg from '@tidemark/kit/drawing'

import * as pass      from '../../../lib/shared/heights/pass.ts'
import { HEIGHTS }    from '../../../lib/shared/heights/schemas.ts'
import type { Reach } from './reading.ts'

/**
 * Where the drawing of a pass reduced places each part, `width` pixels across
 * and `height` down: the pass's disc of radius `r` around the gauge at `cx`
 * and `cy`, the readout's slot `reads` pixels wide from `read`, set at its
 * `side`'s end beside the disc or in the middle beneath it, the bins from
 * `left` to `right` between `top` and `base`, each bead of radius `bead`
 * stacked `pitch` pixels above the one beneath, the bins reaching `reach`
 * centimeters either side of the height, each bin `size` centimeters wide,
 * and the rows of the uncertainties from `rows` down, across the whole
 * drawing.
 */
export interface Frame {
  base   : number
  bead   : number
  cx     : number
  cy     : number
  height : number
  left   : number
  pitch  : number
  r      : number
  reach  : number
  read   : svg.Point
  reads  : number
  right  : number
  rows   : number
  side   : boolean
  size   : number
  top    : number
  width  : number
}

/**
 * The layout's measures in pixels: the narrowest drawing laid out, the
 * narrowest that sets the bins beside the disc, the share of its width the
 * disc's column takes there, how tall the readout's slot stands, the room
 * between it and the bins, how far beneath the bins' base the rows of the
 * uncertainties start, and the room left beneath their last row, beside how
 * many rows there are, one for the spread and one for each uncertainty.
 */
const LAYOUT = { above: 40, axis: 32, beside: 560, column: 0.46, foot: 10, narrowest: 320, read: 60, rows: 4 } as const

/**
 * Lays out the drawing `given` pixels across, rounded and never under
 * `LAYOUT.narrowest`, its beads small enough that the
 * `tallest` of the bins' stacks stands within them, the bins reaching as far
 * and standing as wide as `bins` gives for the gauge. From `LAYOUT.beside`
 * pixels wide the disc stands at the left with the readout and the bins
 * beside it, the bins reaching down to the disc's scale bar, and narrower the
 * readout and the bins stand beneath the disc, with the rows of the
 * uncertainties across the foot either way.
 */
export function framed(given: number, tallest: number, bins: Reach): Frame {
  const width  = Math.max(LAYOUT.narrowest, Math.round(given))
  const { bead, margin, ring, row, tall } = HEIGHTS.figure
  const side   = width >= LAYOUT.beside
  const column = side ? Math.round(width * LAYOUT.column) : width
  const r      = Math.min(ring, column / 2 - margin - 8)
  const cy     = margin + 26 + r
  const below  = cy + r + 44
  const left   = side ? column + 8 : margin + 8
  const right  = width - margin - 8
  const read   = side ? margin : below
  const top    = read + LAYOUT.read + LAYOUT.above
  const base   = side ? Math.max(top + tall * 0.6, below - 30) : top + tall
  const size   = svg.clamp((right - left) / (2 * bins.reach / bins.size + 1) * 0.38, 1, bead)
  const rows   = base + LAYOUT.axis
  return {
    base,
    bead   : size,
    cx     : column / 2,
    cy,
    height : rows + Math.ceil(LAYOUT.rows / (side ? 2 : 1)) * row + LAYOUT.foot,
    left,
    pitch  : Math.min(2 * size + 0.6, (base - top - 4) / Math.max(tallest, 1)),
    r,
    reach  : bins.reach,
    read   : [left, read],
    reads  : right - left,
    right,
    rows,
    side,
    size   : bins.size,
    top,
    width
  }
}

/**
 * Where a point `east` and `north` of the gauge in meters stands on the disc.
 */
export const mapped = (frame: Frame, [east, north]: svg.Point): svg.Point =>
  [frame.cx + east / pass.PASS.radius * frame.r, frame.cy - north / pass.PASS.radius * frame.r]

/**
 * Where the middle of the bin `bin` bins off the height stands across the
 * bins, one for each `size` centimeters from `-reach` to `reach`.
 */
export const binAt = ({ left, reach, right, size }: Frame, bin: number): number =>
  left + (bin + reach / size + 0.5) * (right - left) / (2 * reach / size + 1)

/**
 * Where the middle of the bead `place` beads up its bin's stack stands.
 */
export const stackAt = (frame: Frame, place: number): number => frame.base - frame.bead - 1 - place * frame.pitch
