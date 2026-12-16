import type { Point } from '@tidemark/kit/drawing'

import shipped                                              from '../../rendered/example.json' with { type: 'json' }
import { Gauged, type Sample, type Selected, type Settings } from './gauged.ts'

export { type Document, Gauged, HELD, type Sample, type Selected, type Settings } from './gauged.ts'
export { type Reduced, type Reduction, kept, reduced }                            from './reduction.ts'

/**
 * The pass the page opens on, at the gauge `Example.STATION` names.
 */
export const OPENING = new Gauged(shipped)

/**
 * The opening pass without its samples.
 */
export const PASS = OPENING.pass

/**
 * The settings the widget opens on, the default `tidemark run` takes for each.
 */
export const DEFAULTS: Settings = OPENING.defaults

/**
 * How many resamples the bootstrap draws, the default `tidemark run` takes.
 */
export const RESAMPLES = OPENING.resamples

/**
 * Every sample of the opening pass the document gathers.
 */
export const SAMPLES: readonly Sample[] = OPENING.samples

/**
 * Every surface type a sample of the opening pass sits over, in alphabetical
 * order.
 */
export const SURFACES: readonly string[] = OPENING.surfaces

/**
 * The opening pass reduced under `settings`, which slide 6 of the talk and
 * the visual cards read, as `Gauged.reductionOf` makes it.
 */
export const reductionOf = OPENING.reductionOf

/**
 * The corners of a sample's cell on the opening pass, as `Gauged.cell`
 * places them.
 */
export const cell = (sample: Sample): Point[] => OPENING.cell(sample)

/**
 * The opening pass's samples within the radius and those meeting every
 * condition, as `Gauged.selected` keeps them.
 */
export const selected = (settings: Settings): Selected => OPENING.selected(settings)

/**
 * A length in meters as the uncertainties write it, in centimeters to two
 * places, and none where a reduction states none.
 */
export const centimeters = (meters: number | null): string => meters === null ? 'none' : `${(meters * 100).toFixed(2)} cm`
