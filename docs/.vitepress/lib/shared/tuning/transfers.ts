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
 * The verdict a strand takes on the two-ruler trade: the picked setting, the
 * lowest-scoring setting overall, another setting tying the best within one
 * standard error, a costlier miss within the ruler's ceiling, or a setting
 * scoring past the ceiling.
 */
export type StrandRole = 'best' | 'kept' | 'out' | 'past' | 'tie'

/**
 * One setting drawn as a strand from its reach on the lower ruler up to its
 * held-out network score on the upper ruler, in kilometers and centimeters.
 */
export interface Strand {
  readonly key      : string
  readonly km       : number
  readonly rms      : number
  readonly role     : StrandRole
  readonly setting  : number
  readonly transfer : Transfer
}

/**
 * Every transfer in the order the grid lists them, simplest first.
 */
export const TRANSFERS: readonly Transfer[] = ['none', 'fes', 'gomofs']

/**
 * How each transfer reads in prose and labels, as the page names it.
 */
export const NAMES: Readonly<Record<Transfer, string>> = {
  fes    : 'Tide-referenced transfer',
  gomofs : 'Model-difference transfer',
  none   : 'No transfer'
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
 * The lowest-scoring shipped setting overall.
 */
export const BEST_ROW: Best = BESTS.reduce((low, each) => (each.rms < low.rms ? each : low))

/**
 * The picked setting's radius, in kilometers.
 */
export const PICK_KM = PICK.radius_m / 1000

/**
 * The widest radius a plain reduction without a transfer reads, in kilometers.
 */
export const PLAIN_LIMIT_KM = Math.max(...bestsOf('none').map(one => one.radius_m)) / 1000

/**
 * The widest radius any transfer reads, in kilometers.
 */
export const WIDEST = Math.max(...BESTS.map(one => one.radius_m)) / 1000

/**
 * Every distinct radius the shipped sweep covers, in kilometers, narrowest
 * first.
 */
export const RADII_KM: readonly number[] = [...new Set(BESTS.map(one => one.radius_m / 1000))]
  .toSorted((one, two) => one - two)

/**
 * The transfer-only radii past the plain-reduction limit, folded at the right
 * end of the reach ruler, in kilometers.
 */
export const TAIL_KM: readonly number[] = RADII_KM.filter(km => km > PLAIN_LIMIT_KM)

/**
 * How many even cells of the picked radius span the plain-reduction limit.
 */
export const CELLS = Math.round(PLAIN_LIMIT_KM / PICK_KM)

/**
 * The upper score ruler's two ends in centimeters, starting just below the
 * best score and closing above the non-outlier misses so far-off transfer
 * rows land cleanly at the ceiling.
 */
export const RULER = {
  ceiling : Math.ceil((Math.max(...BESTS.filter(one => one.rms <= PICK.best + 1).map(one => one.rms)) + 0.05) * 5) / 5,
  low     : Math.floor(PICK.best * 10) / 10
}

/**
 * The paint order of strand roles, background misses first and the best and
 * kept settings last on top.
 */
const ORDER: Readonly<Record<StrandRole, number>> = { best: 3, kept: 4, out: 0, past: 1, tie: 2 }

/**
 * Classifies one shipped setting's role on the two-ruler trade.
 */
function roleOf(setting: number, rms: number): StrandRole {
  if (setting === PICK.setting) return 'kept'
  if (setting === BEST_ROW.setting) return 'best'
  if (rms > RULER.ceiling) return 'past'
  if (rms <= PICK.margin) return 'tie'
  return 'out'
}

/**
 * Every shipped setting drawn between the two rulers, each transfer's best at
 * every radius beside the picked setting where it differs from the best,
 * ordered so the best and kept strands draw last on top.
 */
export const STRANDS: readonly Strand[] = [
  ...BESTS.map(one => ({
    key      : `${one.transfer}-${one.radius_m / 1000}-${one.setting}`,
    km       : one.radius_m / 1000,
    rms      : one.rms,
    role     : roleOf(one.setting, one.rms),
    setting  : one.setting,
    transfer : one.transfer
  })),
  ...(BESTS.some(one => one.setting === PICK.setting)
    ? []
    : [{
        key      : `pick-${PICK_KM}-${PICK.setting}`,
        km       : PICK_KM,
        rms      : PICK.rms,
        role     : 'kept' as const,
        setting  : PICK.setting,
        transfer : PICK.transfer
      }])
].toSorted((one, two) => ORDER[one.role] - ORDER[two.role] || one.km - two.km || one.rms - two.rms)

/**
 * How many shipped settings score past the upper ruler's ceiling.
 */
export const PAST = STRANDS.filter(strand => strand.role === 'past').length
