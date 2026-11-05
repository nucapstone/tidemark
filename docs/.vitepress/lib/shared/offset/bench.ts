import * as svg from '@tidemark/kit/drawing'

import { HUES } from './drawn.ts'

/**
 * The radius of the bench mark's disk, in the units of the drawing, which its
 * legs stand at either edge of.
 */
export const RADIUS = 15

/**
 * The cut across both legs, two waves where the meters between the mark and
 * the datums are left out.
 */
export const cut = (from: number, to: number, y: number): string => svg.el('path', {
  class : 'fill-none stroke-1.25 stroke-quiet',
  d     : [y - 6, y + 6]
    .map(level => svg.trail(svg.sampled(from, to, 2, x => level + 2.5 * Math.sin((x - from) / 5))))
    .join(' ')
})

/**
 * The path of the cross a bench mark's disk of `radius` at `at` is struck with.
 */
export const cross = (at: svg.Point, radius: number): string => [0, 90, 180, 270]
  .map(turn => svg.trail([svg.polar(at, radius * 0.35, turn), svg.polar(at, radius * 0.8, turn)]))
  .join(' ')

/**
 * The bench mark as a disk struck with its cross, at `at`.
 */
export const disk = (at: svg.Point): string[] => [
  svg.circle(at, RADIUS, { class: `tr-disc ${HUES.mark.stroke}` }),
  svg.el('path', { class: `fill-none stroke-1.5 ${HUES.mark.stroke}`, d: cross(at, RADIUS) }),
  svg.circle(at, RADIUS * 0.16, { class: HUES.mark.fill })
]

/**
 * One of the mark's legs, from the disk down to the datum its height is read
 * above, broken at `broken` where the meters above the drawing are left out,
 * with a foot on the datum.
 */
export function leg(x: number, top: number, foot: number, hue: string, broken: number): string {
  return svg.el('path', {
    class : `fill-none stroke-2 ${hue}`,
    d     : `${svg.plumb(x, top, broken - 6)} ${svg.plumb(x, broken + 6, foot)} M${svg.xy([x - 7, foot])} h14`
  })
}
