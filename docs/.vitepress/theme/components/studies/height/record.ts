/**
 * A sketched tide at `turn`, in radians of its main swing, with a slower
 * swelling and a smaller swing of its own beside, so it reads as a tide rather
 * than a plain wave. It runs from about minus one to about one.
 */
export const tideAt = (turn: number): number =>
  (0.8 + 0.2 * Math.cos(turn * 0.09)) * Math.sin(turn) * 0.86 + 0.14 * Math.sin(turn * 2.02 + 1)

/**
 * Where a sketched pass lands off its true place, a fixed small wander on each
 * so it reads as a measurement, from about minus one to about one.
 */
export const wander = (index: number): number => Math.sin(index * 12.9898 + 0.7) * 0.5 + Math.sin(index * 4.1414) * 0.5
