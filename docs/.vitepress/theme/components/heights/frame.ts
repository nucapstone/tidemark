import * as svg from '@tidemark/kit/drawing'

import * as pass   from '../../../lib/shared/heights/pass.ts'
import { HEIGHTS } from '../../../lib/shared/heights/schemas.ts'

/**
 * Where the drawing of a pass reduced places each part, `width` pixels across
 * and `height` down: the pass's disc of radius `r` around the gauge at `cx`
 * and `cy`, the readout's slot `reads` pixels wide from `read`, set at its
 * `side`'s end beside the disc or in the middle beneath it, the bins from
 * `left` to `right` between `top` and `base`, each bead of radius `bead`
 * stacked `pitch` pixels above the one beneath, and the rows of the
 * uncertainties from `rows` down, across the whole drawing.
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
  read   : svg.Point
  reads  : number
  right  : number
  rows   : number
  side   : boolean
  top    : number
  width  : number
}

/**
 * The bins the drawing stacks, one for each centimeter from `-reach` to
 * `reach` off the height.
 */
const BINS = 2 * HEIGHTS.figure.reach + 1

/**
 * The layout's measures in pixels: the narrowest drawing that sets the bins
 * beside the disc, the share of its width the disc's column takes there, and
 * how tall the readout's slot stands.
 */
const LAYOUT = { beside: 560, column: 0.46, read: 96 } as const

/**
 * Lays out the drawing `width` pixels across, its beads small enough that the
 * `tallest` of the bins' stacks stands within them. From `LAYOUT.beside`
 * pixels wide the disc stands at the left with the readout and the bins
 * beside it, the bins reaching down to the disc's scale bar, and narrower the
 * readout and the bins stand beneath the disc, with the uncertainties across
 * the foot either way.
 */
export function framed(width: number, tallest: number): Frame {
  const { bead, margin, ring, row, tall } = HEIGHTS.figure
  const side   = width >= LAYOUT.beside
  const column = side ? Math.round(width * LAYOUT.column) : width
  const r      = Math.min(ring, column / 2 - margin - 8)
  const cy     = margin + 26 + r
  const below  = cy + r + 44
  const left   = side ? column + 8 : margin + 8
  const right  = width - margin - 8
  const read   = side ? margin : below
  const top    = read + LAYOUT.read + 26
  const base   = side ? Math.max(top + tall * 0.6, below - 30) : top + tall
  const size   = svg.clamp((right - left) / BINS * 0.38, 1, bead)
  const rows   = base + 44
  return {
    base,
    bead   : size,
    cx     : column / 2,
    cy,
    height : rows + 4 * row + margin,
    left,
    pitch  : Math.min(2 * size + 0.6, (base - top - 4) / Math.max(tallest, 1)),
    r,
    read   : [left, read],
    reads  : right - left,
    right,
    rows,
    side,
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
 * Where the middle of the bin `bin` centimeters off the height stands across
 * the bins.
 */
export const binAt = (frame: Frame, bin: number): number =>
  frame.left + (bin + HEIGHTS.figure.reach + 0.5) * (frame.right - frame.left) / BINS

/**
 * Where the middle of the bead `place` beads up its bin's stack stands.
 */
export const stackAt = (frame: Frame, place: number): number => frame.base - frame.bead - 1 - place * frame.pitch
