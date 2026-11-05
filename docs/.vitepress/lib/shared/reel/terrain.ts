import * as svg                                from '@tidemark/kit/drawing'
import { type GeoPermissibleObjects, geoArea } from 'd3-geo'

import grid from '../terrain/grid.json' with { type: 'json' }

import type { Level }   from '../front/aloft/level.ts'
import type { Terrain } from '../front/aloft/terrain.ts'
import type { Plate }   from '../front/cycle/plate.ts'

/**
 * How near together, in the plate's units, the points of a step are kept, which
 * holds a trace coarser than the grid's while each point stays near a pixel at
 * the widths the plate is drawn.
 */
const THIN = 2.5

/**
 * A closed ring of the grid as a polygon, wound so it encloses its own small
 * patch of the sphere, which d3-geo reads as the polygon's inside.
 */
function patch(flat: readonly number[]): GeoJSON.Position[][] {
  const ring = svg.pairsOf(flat).map(([longitude, latitude]) => [longitude, latitude])
  const area = geoArea({ coordinates: [ring], type: 'Polygon' })
  return [area > svg.TAU ? ring.toReversed() : ring]
}

/**
 * The closed rings `level` tints, each a flat run of longitudes and latitudes,
 * as the grid holds them.
 */
export function ringsOf({ height, side }: Level): readonly number[][] {
  const steps = side === 'sea' ? grid.deep : grid.rise
  return steps.find(([at]) => at === height)![1] as number[][]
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
export const shapeOf = (level: Level): GeoPermissibleObjects =>
  ({ coordinates: ringsOf(level).map(patch), type: 'MultiPolygon' })

/**
 * Every level `terrain` shows traced onto `plate`, as the paths a drawing of
 * the plate names after `prefix`.
 */
export const traced = (terrain: Terrain, plate: Plate, prefix: string): string =>
  terrain.levels.map(level => svg.el('path', {
    'd'             : plate.traced(shapeOf(level), THIN),
    'fill-rule'     : 'evenodd',
    'id'            : `${prefix}${level.name}`,
    'vector-effect' : 'non-scaling-stroke'
  })).join('')
