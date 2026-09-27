/**
 * The ink of the 404 as a browser measures it, set in the display face at the
 * size the orbit sets it.
 */
export const INK = {
  actualBoundingBoxAscent  : 60.94,
  actualBoundingBoxDescent : 22,
  actualBoundingBoxLeft    : -1.1,
  actualBoundingBoxRight   : 184.47
}

/**
 * How far apart the largest and the smallest of `values` stand.
 */
export const spread = (values: readonly number[]): number => Math.max(...values) - Math.min(...values)
