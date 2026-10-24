/**
 * Seeded noise, so a drawing that scatters dots, or a sound that rolls dice,
 * comes out the same every time.
 */

/**
 * A generator of numbers from zero up to one, the same run of them for every
 * `seed`, by the mulberry32 mix of a counter.
 */
export function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state     = (state + 0x6d_2b_79_f5) >>> 0
    let mixed = state
    mixed     = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed    ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
  }
}
