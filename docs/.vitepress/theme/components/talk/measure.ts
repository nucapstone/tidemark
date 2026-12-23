/** Samples per second the recording is decoded at, as the talk's video read it. */
export const DECODED_RATE = 48_000

/** Measured steps per second, one for each frame of the talk's video. */
export const STEPS = 60

/** The samples from one step to the next. */
export const HOP = DECODED_RATE / STEPS

/** The mean square of each step of `samples`, the last one over the samples it has. */
export function measured(samples: Float32Array): Float32Array<ArrayBuffer> {
  return Float32Array.from({ length: Math.ceil(samples.length / HOP) }, (_, step) => {
    const span = samples.subarray(step * HOP, (step + 1) * HOP)
    let power = 0
    for (const sample of span) power += sample ** 2
    return power / span.length
  })
}
