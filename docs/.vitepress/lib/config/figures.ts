import * as drawings             from '../shared/drawing/drawings.ts'
import { type Drawing, FOCUSES } from '../shared/drawing/paint.ts'
import { networkCycle }          from '../shared/front/cycle/rest.ts'
import { networkAtRest }         from '../shared/schedule/network.ts'

/**
 * One drawing a page embeds, meaning the module that draws it and the key in
 * `docs/references.bib` of each data product it is drawn from, none for a
 * drawing no data shapes.
 */
export interface Figure {
  cites? : readonly string[]
  draw   : () => Drawing
}

/**
 * The data products the network's drawings are drawn from, in the order a
 * reader meets them on the map: the coast the two boundary files are cut from,
 * the gauges each service catalogs, and the passes whose swaths cover them.
 */
const NETWORK = ['statcan2021', 'census2024', 'gmri2026', 'usgs1994', 'coops2026', 'swot2025'] as const

/**
 * Each drawing a page embeds, under the name it is committed as, which both
 * `mise draw` and the renderer draw from.
 */
export const FIGURES: Readonly<Record<string, Figure>> = {
  error_sources   : { draw: drawings.coastSection },
  measurement_sum : { draw: drawings.measurementChain },
  network_cycle   : { cites: [...NETWORK, 'ryan2009'], draw: networkCycle },
  network_map     : { cites: NETWORK, draw: networkAtRest },
  ...Object.fromEntries(FOCUSES.map(focus => [`error_${focus}`, { draw: () => drawings.errorFrame(focus) }]))
}
