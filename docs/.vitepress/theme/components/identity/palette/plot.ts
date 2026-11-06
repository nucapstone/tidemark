import { WIDEST } from '@tidemark/kit/controls'
import { range }  from '@tidemark/kit/drawing'

import { contrast, lightness } from '../../../../lib/shared/identity/color.ts'
import * as palette            from '../../../../lib/shared/identity/palette.ts'
import { WIDGETS }             from '../../../../lib/shared/identity/schemas.ts'

/**
 * One point where the curve draws it, in the plot's own pixels, beside how
 * wide a circle it is drawn as.
 */
export interface Drawn {
  r : number
  x : number
  y : number
}

/**
 * What the curve draws for one scheme, meaning a point per slot, where every
 * slot past the end of the color's ladder repeats the last ramp step's place
 * with no circle, and the ring round the ramp step picked.
 */
export interface Line {
  halo   : Drawn
  points : readonly Drawn[]
}

/**
 * The most colors any one ladder holds, a declared color beside its ramp steps,
 * which is how many points each line keeps, so a line glides from one color's
 * ladder to another's point by point.
 */
const SLOTS = Math.max(...Object.values(palette.LADDERS).map(ladder => ladder.length))

/**
 * How many numbers one scheme's line glides, three for each point and two for
 * the ring.
 */
const SPAN  = SLOTS * 3 + 2

/**
 * Every number the curve glides from one pick to the next, meaning for each
 * scheme in turn each slot's place across and up and how much of its circle
 * shows, then the ring's place across and up.
 */
export function aimed(color: palette.DeclaredName, step: palette.PaletteName): number[] {
  const ladder = palette.LADDERS[color]
  return palette.SCHEMES.flatMap(scheme => range(0, SLOTS - 1, 1)
    .flatMap(slot => placed(scheme, rampStepOf(ladder, slot)).concat(slot < ladder.length ? 1 : 0))
    .concat(placed(scheme, step)))
}

/**
 * What the curve draws for the scheme at `at` in the order `SCHEMES` holds
 * them, read out of the numbers it glides and set in the plot's pixels.
 */
export function lineOf(at: number, glided: readonly number[], width: number): Line {
  const from    = at * SPAN
  const drawnAt = (index: number, r: number): Drawn =>
    Object.assign(pixel(glided[from + index]!, glided[from + index + 1]!, width), { r: r })
  return {
    halo   : drawnAt(SLOTS * 3, WIDGETS.palette.curve.halo),
    points : range(0, SLOTS - 1, 1).map(slot =>
      drawnAt(slot * 3, glided[from + slot * 3 + 2]! * WIDGETS.palette.curve.point))
  }
}

/**
 * Where a place across and up the plot, each from 0 to 1, stands in its
 * pixels, whole ones, so every point and every line of the frame sits on the
 * pixel grid.
 */
export function pixel(across: number, up: number, width: number): { x: number, y: number } {
  const { height, inset } = WIDGETS.palette.curve
  return {
    x : Math.round(inset.left + across * (width - inset.left - inset.right)),
    y : Math.round(inset.top + (1 - up) * (height - inset.top - inset.bottom))
  }
}

/**
 * Where a ramp step stands before the plot's size is known, as its lightness
 * across and its contrast against the page up, each from 0 to 1.
 */
function placed(scheme: palette.Scheme, token: palette.PaletteName): number[] {
  const color = palette.PALETTE[token]
  return [lightness(color), rise(contrast(color, palette.shadeOf('page', scheme)).ratio)]
}

/**
 * The ramp step a slot draws, the last one on the ladder for every slot past
 * its end.
 */
export const rampStepOf = (ladder: readonly palette.PaletteName[], slot: number): palette.PaletteName =>
  ladder[Math.min(slot, ladder.length - 1)]!

/**
 * How far up the plot a contrast stands, from 0 at 1:1 to 1 at 21:1 on a
 * logarithmic scale, which is how far apart the thresholds read to the eye.
 */
export const rise = (ratio: number): number => Math.log(ratio) / Math.log(WIDEST)
