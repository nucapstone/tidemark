import shipped from '../../rendered/tuning.json' with { type: 'json' }

import { rowsOf } from '../common/columns.ts'

/**
 * Which transfer moves a setting's level to the gauge, none, the
 * tide-referenced transfer on FES2022, or the model-difference transfer on
 * GoMOFS, as the sweep's grid names it.
 */
export type Transfer = 'fes' | 'gomofs' | 'none'

/**
 * The best setting under one transfer at one radius, as `tidemark tune`
 * ships it, its held-out network score and that score's standard error in
 * centimeters.
 */
export interface Best {
  readonly error    : number
  readonly radius_m : number
  readonly rms      : number
  readonly setting  : number
  readonly transfer : Transfer
}

/**
 * Every transfer in the order the grid lists them, simplest first.
 */
export const TRANSFERS: readonly Transfer[] = ['none', 'fes', 'gomofs']

/**
 * How each transfer reads over its panel, as the page names it.
 */
export const NAMES: Readonly<Record<Transfer, string>> = {
  fes    : 'Tide-referenced transfer',
  gomofs : 'Model-difference transfer',
  none   : 'No transfer'
}

/**
 * The series hue each transfer takes, as a fill and a pen.
 */
export const HUES: Readonly<Record<Transfer, { fill: string, pen: string }>> = {
  fes    : { fill: 'fill-seacaller-shown', pen: 'pen-seacaller-shown' },
  gomofs : { fill: 'fill-cashmere-shown', pen: 'pen-cashmere-shown' },
  none   : { fill: 'fill-toronto-shown', pen: 'pen-toronto-shown' }
}

/**
 * Every best setting `tidemark tune` shipped.
 */
export const BESTS: readonly Best[] = rowsOf(shipped.transfers) as Best[]

/**
 * The setting the sweep picks, its radius and transfer, and its score, the
 * best score, and the margin, the best plus its standard error, each score
 * in centimeters.
 */
export const PICK = shipped.pick as {
  readonly best     : number
  readonly margin   : number
  readonly radius_m : number
  readonly rms      : number
  readonly setting  : number
  readonly transfer : Transfer
}

/**
 * The best settings under `transfer`, in the order of their radii.
 */
export const bestsOf = (transfer: Transfer): Best[] =>
  BESTS.filter(one => one.transfer === transfer).toSorted((one, two) => one.radius_m - two.radius_m)

/**
 * The widest radius any transfer reads, in kilometers.
 */
export const WIDEST = Math.max(...BESTS.map(one => one.radius_m)) / 1000

/**
 * The score axis every panel shares, from a centimeter under the best score
 * to a centimeter over the highest standard error bar any best reaches, in
 * whole centimeters.
 */
export const SCORES = {
  high : Math.ceil(Math.max(...BESTS.map(one => one.rms + one.error)) + 0.5),
  low  : Math.floor(PICK.best - 0.5)
}
