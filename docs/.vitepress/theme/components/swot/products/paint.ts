import { STEPS } from '../../../../lib/shared/data/products.ts'

/**
 * The color a sample falling in `step` of the scale is painted, mixed from the
 * two ends of the scale under either scheme.
 */
export const paintOf = (step: number): string =>
  `color-mix(in oklch, var(--tm-apricot-shown) ${step / STEPS * 100}%, var(--tm-toronto-shown))`
