/**
 * Slide 1's chart as a map: the part of the stage it fills, the projection
 * that places Maine's coast there, and the tide its drawing keeps.
 */
import { geoMercator } from 'd3-geo'

/**
 * The chart's foot, where the floated banner leaves it, and the sides of the
 * frame's inner rule it runs between.
 */
export const AREA = { foot: 864, left: 36, right: 1564, top: 148 } as const
/**
 * The stage units in a degree of longitude, and where 71.1° W on 44° N falls.
 */
const DEGREE = (0.72 * 1600) / 4.6
const PIN = { at: [-71.1, 44], x: 480, y: 560 } as const
/**
 * One rise and fall of the tide, as the first talk's gauge keeps it.
 */
export const TIDE = 11_000

export const projection = geoMercator()
  .scale((DEGREE * 180) / Math.PI)
  .center([...PIN.at])
  .translate([PIN.x, PIN.y])
export const at = (longitude: number, latitude: number): [number, number] => projection([longitude, latitude])!
