import shipped from '../../rendered/jumps.json' with { type: 'json' }

import { rowsOf }                              from '../common/columns.ts'
import { GAUGES }                              from '../residuals/residuals.ts'
import { type Product, productOf, productsIn } from './spreads.ts'

export type { Product } from './spreads.ts'

/**
 * The jump one change makes in SWOT less the gauge for one product and
 * correction, at one gauge or across every gauge where `station` is empty, as
 * `tidemark measure` ships it, the jump and its 95% interval in centimeters
 * beside the days the change spans, the days each window holds, and the
 * passes and samples on either side.
 */
export interface Jump {
  readonly after          : number
  readonly before         : number
  readonly change         : string
  readonly corrected      : boolean
  readonly days           : number
  readonly end            : string
  readonly file           : string
  readonly high           : number
  readonly jump           : number
  readonly kind           : string
  readonly level          : string
  readonly low            : number
  readonly samples_after  : number
  readonly samples_before : number
  readonly start          : string
  readonly station        : string | null
}

/**
 * Every jump `tidemark measure` shipped.
 */
export const JUMPS: readonly Jump[] = rowsOf(shipped.jumps)

/**
 * Every product the jumps file holds a jump of, Level 3 first.
 */
export const PRODUCTS: readonly Product[] = productsIn(JUMPS)

/**
 * Every jump of the product `key`, in the order the jumps file keeps them.
 */
export const inProduct = (key: string): readonly Jump[] => JUMPS.filter(jump => productOf(jump) === key)

/**
 * How far from zero the farthest end of any interval of `held` reaches, in
 * centimeters, or 5 cm where none reaches that far.
 */
export const reachOf = (held: readonly Jump[]): number =>
  Math.max(5, ...held.flatMap(jump => [Math.abs(jump.low), Math.abs(jump.high)]))

/**
 * The name a figure sets for the gauge `station`, the label `tidemark
 * compare` ships for it, or every gauge where the jump names none.
 */
export const namedOf = (station: string | null): string =>
  station === null ? 'Every gauge' : GAUGES.find(each => each.station === station)?.label ?? station
