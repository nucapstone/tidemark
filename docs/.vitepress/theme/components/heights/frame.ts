import * as svg from '@tidemark/kit/drawing'

import * as pass   from '../../../lib/shared/heights/pass.ts'
import { HEIGHTS } from '../../../lib/shared/heights/schemas.ts'

/**
 * Where the drawing of a pass reduced places each part, `width` pixels across
 * and `height` down: the pass's disc of radius `r` around the gauge at `cx`
 * and `cy`, the bins from `left` to `right` between `top` and `base`, each
 * bead of radius `bead` stacked `pitch` pixels above the one beneath, and the
 * rows of the uncertainties from `rows` down.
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
  right  : number
  rows   : number
  top    : number
  width  : number
}

/**
 * The bins the drawing stacks, one for each centimeter from `-reach` to
 * `reach` off the height.
 */
const BINS = 2 * HEIGHTS.figure.reach + 1

/**
 * Lays out the drawing `width` pixels across, its beads small enough that the
 * `tallest` of the bins' stacks stands within them.
 */
export function framed(width: number, tallest: number): Frame {
  const { bead, margin, ring, row, tall } = HEIGHTS.figure
  const r      = Math.min(ring, width / 2 - margin - 8)
  const cy     = margin + 26 + r
  const top    = cy + r + 72
  const base   = top + tall
  const [left, right] = [margin + 8, width - margin - 8]
  const size   = svg.clamp((right - left) / BINS * 0.38, 1, bead)
  const rows   = base + 44
  return {
    base,
    bead   : size,
    cx     : width / 2,
    cy,
    height : rows + 14 + 4 * row + margin,
    left,
    pitch  : Math.min(2 * size + 0.6, (tall - 4) / Math.max(tallest, 1)),
    r,
    right,
    rows,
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
