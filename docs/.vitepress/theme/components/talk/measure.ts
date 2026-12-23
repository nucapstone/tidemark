import { clamp } from '@tidemark/kit/drawing'

/**
 * The recording reduced to one entry a step: how loud and how bright the window
 * ending there is, and the mean square of the step that opens there.
 */
export interface Heard {
  bright : Float32Array<ArrayBuffer>
  level  : Float32Array<ArrayBuffer>
  power  : Float32Array<ArrayBuffer>
}

/**
 * A stretch of the recording to measure, whose first step opens `lead` samples
 * in, after the samples its window looks back over.
 */
export interface Share {
  lead    : number
  samples : Float32Array<ArrayBuffer>
}

/** Samples per second the recording is decoded at, as the talk's video read it. */
export const DECODED_RATE = 48_000

/** The decibels between a level of zero and a level of one. */
export const RANGE = 40

/** Readings of the voice per second, one for each frame of the talk's video. */
export const STEPS = 60

/** The samples each reading looks back over. */
export const WINDOW = 2048

/** The samples from one reading to the next. */
export const HOP = DECODED_RATE / STEPS

/** The sum of the squares of the samples from `from` to `to`, silent outside them. */
function energy(samples: Float32Array, from: number, to: number): number {
  let power = 0
  for (let n = Math.max(0, from); n < Math.min(to, samples.length); n++) power += samples[n]! ** 2
  return power
}

/** Silent readings for `steps` steps. */
export const blank = (steps: number): Heard => ({
  bright : new Float32Array(steps),
  level  : new Float32Array(steps),
  power  : new Float32Array(steps)
})

/**
 * Measures the window ending at each step of a share. The level is zero at
 * −50 dBFS and one at −10, unbounded on either side. The brightness is the
 * difference power relative to the signal power, read as a frequency and scaled
 * to 4 kHz.
 */
export function measured({ lead, samples }: Share): Heard {
  const scale = DECODED_RATE / (2 * Math.PI * 4000)
  const heard = blank(Math.ceil((samples.length - lead) / HOP))
  for (let k = 0; k < heard.level.length; k++) {
    const to = lead + k * HOP
    const power = energy(samples, to - WINDOW, to)
    let difference = 0
    for (let n = Math.max(1, to - WINDOW + 1); n < to; n++) difference += (samples[n]! - samples[n - 1]!) ** 2
    heard.level[k] = (10 * Math.log10(power / WINDOW + 1e-12) + 50) / RANGE
    heard.bright[k] = power ? clamp(scale * Math.sqrt(difference / power)) : 0.5
    heard.power[k] = energy(samples, to, to + HOP) / Math.min(HOP, samples.length - to)
  }
  return heard
}
