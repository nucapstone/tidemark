import type * as svg from '@tidemark/kit/drawing'

/**
 * The drawing's two layouts, `wide` across a desktop's column and `narrow`
 * across a phone's.
 */
export type Layout = 'narrow' | 'wide'

/**
 * Where the drawing lays its parts at one layout: the meters of height each
 * unit of the plate stands for, the level NAVD 88 is drawn at, the bench
 * mark's middle, the offset's dimension line, VDatum's band, and how wide the
 * plate stands, each in the units its box is drawn in, which scale to the
 * column.
 */
export interface Rungs {
  dimension : number
  mark      : svg.Point
  navd      : number
  scale     : number
  vdatum    : number
  width     : number
}

/**
 * The room a line of revealed words takes beneath the one before it.
 */
export const LINE = 17
/**
 * The reading the drawing carries onto NAVD 88, in meters above the gauge's
 * datum, an example set between the two datums rather than a reading taken
 * from a gauge's series.
 */
export const READING = 1
/**
 * The drawing at each layout, its units drawn to the meters of `scale`, so the
 * gap between the datums is the offset to scale.
 */
export const RUNGS: Readonly<Record<Layout, Rungs>> = {
  narrow : { dimension: 330, mark: [40, 104], navd: 232, scale: 116, vdatum: 250, width: 360 },
  wide   : { dimension: 478, mark: [232, 42], navd: 172, scale: 90, vdatum: 600, width: 688 }
}
