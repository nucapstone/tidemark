/**
 * How far apart the largest and the smallest of `values` stand.
 */
export const spread = (values: readonly number[]): number => Math.max(...values) - Math.min(...values)
