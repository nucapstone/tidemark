import * as svg                                from '@tidemark/kit/drawing'
import { type GeoPermissibleObjects, geoArea } from 'd3-geo'

import grid from '../../../../classroom/presentations/1.0/data/terrain.json' with { type: 'json' }

import type { Level }   from '../front/aloft/level.ts'
import type { Terrain } from '../front/aloft/terrain.ts'
import type { Plate }   from '../front/cycle/plate.ts'

/**
 * How near together, in the plate's units, the points of a step and of a
 * contour line are kept, which holds a trace coarser than the grid's while each
 * point stays near a pixel at the widths the plate is drawn.
 */
const THIN = { contour: 3, step: 2.5 } as const

/**
 * The longitude and latitude pairs a flat run of `flat` numbers holds.
 */
const pairsOf = (flat: readonly number[]): GeoJSON.Position[] =>
  Array.from({ length: flat.length / 2 }, (_, at) => [flat[2 * at]!, flat[2 * at + 1]!])

/**
 * A closed ring of the grid as a polygon, wound so it encloses its own small
 * patch of the sphere, which d3-geo reads as the polygon's inside.
 */
function patch(flat: readonly number[]): GeoJSON.Position[][] {
  const ring = pairsOf(flat)
  const area = geoArea({ coordinates: [ring], type: 'Polygon' })
  return [area > svg.TAU ? ring.toReversed() : ring]
}

/**
 * Every level `terrain` shows traced onto `plate`, as the file a page serves for
 * a drawing of the plate to reach each of them in, under its level's name.
 */
export const served = (terrain: Terrain, plate: Plate): string =>
  `${svg.el('svg', { xmlns: 'http://www.w3.org/2000/svg' }, [traced(terrain, plate, '')])}\n`

/**
 * What the grid holds at `level`, as one shape.
 */
export function shapeOf({ height, kind, side }: Level): GeoPermissibleObjects {
  if (kind === 'step') {
    const steps = side === 'sea' ? grid.deep : grid.rise
    const rings = steps.find(([at]) => at === height)![1] as number[][]
    return { coordinates: rings.map(patch), type: 'MultiPolygon' }
  }
  const lines = side === 'sea' ? grid.sea : grid.land
  const runs  = lines.filter(([at]) => at === height).map(([, flat]) => pairsOf(flat as number[]))
  return { coordinates: runs, type: 'MultiLineString' }
}

/**
 * Every level `terrain` shows traced onto `plate`, as the paths a drawing of the
 * plate names after `prefix`, or nothing where a take shows no terrain.
 */
export const traced = (terrain: Terrain | undefined, plate: Plate, prefix: string): string =>
  (terrain?.levels ?? []).map(level => svg.el('path', {
    'd'             : plate.traced(shapeOf(level), THIN[level.kind]),
    'fill-rule'     : 'evenodd',
    'id'            : `${prefix}${level.name}`,
    'vector-effect' : 'non-scaling-stroke'
  })).join('')
