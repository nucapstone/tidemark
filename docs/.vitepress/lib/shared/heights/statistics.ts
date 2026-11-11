/**
 * The scale that turns a median absolute deviation into a standard deviation
 * over normally distributed values, 1/Φ⁻¹(3/4), which `Reduction.deviation`
 * takes from scipy as `normal`.
 */
const NORMAL = 1.482_602_218_505_602

/**
 * The median of `values`, the mean of the middle two where they are even in
 * number, read by sorting them as a typed array, which over the bootstrap's
 * resamples runs about three times faster than `median` in `d3-array`.
 */
export function median(values: ArrayLike<number>): number {
  const sorted = Float64Array.from(values).toSorted()
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

/**
 * The median absolute deviation of `values` about their median.
 */
export function deviation(values: readonly number[]): number {
  const middle = median(values)
  return median(values.map(value => Math.abs(value - middle)))
}

/**
 * The spread of `values` as a standard deviation, read as their median
 * absolute deviation scaled to equal it over normally distributed values.
 */
export function spread(values: readonly number[]): number {
  return NORMAL * deviation(values)
}
