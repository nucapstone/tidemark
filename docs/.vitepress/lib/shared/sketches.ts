import * as coast                 from './coast.ts'
import * as drawings              from './drawings.ts'
import { CROPS, type Crops }      from './front-schemas.ts'
import { type Drawing, embedded } from './paint.ts'
import { CHART }                  from './schemas.ts'
import { STATIONS }               from './stations.ts'
import { type Box, scoped }       from './svg.ts'

export type Sketched = keyof Crops

/**
 * The suffix every id in a thumbnail takes, so a thumbnail and the drawing it
 * was cut from can share a page.
 */
const SCOPE = 'reading'
/**
 * The drawing each of these sections opens on, cut to the thumbnail's shape.
 */
const CUT: Readonly<Record<Sketched, () => string>> = {
  background     : () => cutTo(drawings.measurementChain(), CROPS.background),
  'related-work' : () => cutTo(drawings.coastSection(), CROPS['related-work']),
  sources        : () => coast.coastChart(STATIONS, CHART, CROPS.sources)
}

const cutTo = (drawing: Drawing, box: Box): string => embedded({ ...drawing, box }, '')

/**
 * The analysis graph as a thumbnail, whose layout carries dagre, so its module
 * loads only once a thumbnail of it is wanted.
 */
export async function graphSketch(): Promise<string> {
  const { analysisGraph } = await import('./analysis-plate.ts')
  return scoped(analysisGraph(), SCOPE)
}

export const sketched = (section: string): section is Sketched => Object.hasOwn(CROPS, section)

/**
 * The drawing a section opens on, cut to a thumbnail's shape, with ids of its
 * own.
 */
export const sketchOf = (section: Sketched): string => scoped(CUT[section](), SCOPE)
