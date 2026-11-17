import { clamp } from '@tidemark/kit/drawing'
import { least } from 'd3-array'

/**
 * One gauge as the filter's map draws it: where it stands, where its mark
 * sits once gauges nearer than a mark's width are fanned apart about their
 * middle, and its name in two parts, the place before the first comma and
 * the rest.
 */
export interface Spot {
  anchor  : boolean
  head    : string
  rest    : string
  station : string
  true    : readonly [number, number]
  x       : number
  y       : number
}

/**
 * Where a name's box stands on the map, in pixels from its top left corner.
 */
export interface Box { from: number, tall: number, top: number, wide: number }

/**
 * A place a name's box is tried at, beside how far it stands from its gauge.
 */
type Tried = Box & { far: number }

/**
 * The width one character of a name's place takes in the display face at
 * 16 px, and the line it sets on, in pixels.
 */
const CHAR = 9.6
const LINE = 20

/**
 * Whether two boxes cross.
 */
export const crossed = (box: Box, other: Box): boolean =>
  box.from < other.from + other.wide
  && other.from < box.from + box.wide
  && box.top < other.top + other.tall
  && other.top < box.top + box.tall

/**
 * Lists the places a name `wide` by `tall` is tried at about `spot`: level
 * with it on its right before its left, a step below or above or a little
 * further out on the same sides, then centered under or over it.
 */
function triedAbout(spot: Spot, wide: number, tall: number, width: number): Tried[] {
  const level = spot.y - tall / 2
  const steps = Array.from({ length: 17 }, (_, rank) => (rank % 2 ? 1 : -1) * Math.ceil(rank / 2) * 7)
  const sides = [0, 8, 16, 24, 32, 48, 64, 80, 96].flatMap(out => steps.flatMap(step => [
    { far: out + Math.abs(step), from: spot.x + 13 + out, tall, top: level + step, wide },
    { far: out + Math.abs(step) + 3, from: spot.x - 13 - out - wide, tall, top: level + step, wide }
  ]))
  const ends = [spot.x - wide / 2, spot.x - 24, spot.x + 24 - wide].flatMap(from => {
    const under = clamp(from, 4, width - 4 - wide)
    return [14, 21, 28, 35, 42, 56, 70, 84].flatMap(step => [
      { far: step + 20, from: under, tall, top: spot.y + step, wide },
      { far: step + 20, from: under, tall, top: spot.y - step - tall, wide }
    ])
  })
  return [...sides, ...ends]
}

/**
 * Places a gauge's name at the nearest of the places `triedAbout` lists
 * that stays inside the plate and covers no other mark and no box in
 * `avoid`, at whole pixels. The place rests on the plate alone, so a name
 * never moves while it stands.
 */
export function besideOf(
  spot   : Spot,
  spots  : readonly Spot[],
  width  : number,
  height : number,
  picked : boolean,
  avoid  : readonly Box[] = []
): Box {
  const words   = Math.max(spot.head.length * CHAR, picked ? spot.rest.length * 7.6 : 0) + 20
  const wide    = Math.min(190, words)
  const tall    = Math.ceil(words / 190) * LINE + (spot.rest && picked ? 16 : 0) + 10
  const marks   = spots
    .filter(other => other !== spot)
    .map(other => ({ from: other.x - 7, tall: 14, top: other.y - 7, wide: 14 }))
  const fits    = (box: Box): boolean =>
    box.from >= 4 && box.top >= 4 && box.from + box.wide <= width - 4 && box.top + box.tall <= height - 4
  const covered = (box: Box): number => [...marks, ...avoid].filter(other => crossed(box, other)).length
  const cost    = (box: Tried): number => (fits(box) ? 0 : 1e5) + covered(box) * 1000 + box.far
  const best    = least(triedAbout(spot, wide, tall, width), cost)!
  return {
    from : Math.round(clamp(best.from, 4, width - 4 - wide)),
    tall : Math.round(tall),
    top  : Math.round(clamp(best.top, 4, height - 4 - tall)),
    wide : Math.round(wide)
  }
}
