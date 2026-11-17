import * as svg from '@tidemark/kit/drawing'
import { zip }  from 'd3-array'

import shipped from '../../rendered/passes.json' with { type: 'json' }

import { rowsOf } from '../common/columns.ts'

/**
 * One pass whose nadir track runs within 60 km of a gauge, meaning its number,
 * the direction it flew over the ground in degrees clockwise from true north,
 * and its ground track as longitude and latitude pairs in the order it flew
 * them.
 */
export interface Pass {
  heading : number
  number  : number
  track   : readonly svg.Point[]
}

/**
 * Every pass whose nadir track runs within 60 km of a gauge, under its number.
 */
export const PASSES: ReadonlyMap<number, Pass> = new Map(rowsOf(shipped.passes).map(one => [one.pass_number, {
  heading : one.heading,
  number  : one.pass_number,
  track   : one.track.map(([longitude, latitude]) => [longitude!, latitude!] as const)
}]))
/**
 * The outline of each half swath of every pass that covers a gauge, as
 * longitude and latitude pairs running out along its inner edge and back
 * along its outer edge, each pass's left half and then its right as seen
 * facing the way the satellite flies.
 */
export const SWATHS: readonly (readonly svg.Point[])[] = zip(shipped.swaths.left, shipped.swaths.right)
  .flat()
  .map(outline => outline.map(([longitude, latitude]) => [longitude!, latitude!] as const))
/**
 * Each pass's two half swaths under its number, which `SWATHS` lists after one
 * another in the order `PASSES` runs.
 */
export const HALVES: ReadonlyMap<number, readonly (readonly svg.Point[])[]> = new Map([...PASSES.keys()]
  .map((number, index) => [number, SWATHS.slice(2 * index, 2 * index + 2)]))

/**
 * The point on a track nearest `at`, measured on the plate, beside how far
 * along the track from its first point that point lies.
 */
function nearestOn(at: svg.Point, track: readonly svg.Point[]): { along: number, foot: svg.Point } {
  let nearest = { along: 0, foot: track[0]! }
  let run     = 0
  for (const [index, to] of track.slice(1).entries()) {
    const from  = track[index]!
    const along = [to[0] - from[0], to[1] - from[1]] as const
    const span  = along[0] ** 2 + along[1] ** 2
    const share = svg.clamp(((at[0] - from[0]) * along[0] + (at[1] - from[1]) * along[1]) / (span || 1))
    const foot  = [from[0] + share * along[0], from[1] + share * along[1]] as const
    const reach = Math.sqrt(span)
    const near  = svg.distance(foot, at) < svg.distance(nearest.foot, at)
    if (near) nearest = { along: run + share * reach, foot }
    run += reach
  }
  return nearest
}

/**
 * How far along a track, from its first point and measured on the plate, the
 * point nearest `at` lies, which orders the places a pass reaches.
 */
export const alongOf = (at: svg.Point, track: readonly svg.Point[]): number => nearestOn(at, track).along

/**
 * The point on a track nearest `at`, measured on the plate, which is where the
 * line of the swath crossing a gauge meets the track.
 */
export const footOf = (at: svg.Point, track: readonly svg.Point[]): svg.Point => nearestOn(at, track).foot

/**
 * Whether a pass flew north over the gauges rather than south.
 */
export const northbound = (pass: Pass): boolean => Math.cos(pass.heading * svg.DEGREE) > 0
