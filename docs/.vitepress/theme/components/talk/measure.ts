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

/** Readings of the voice per second, one for each frame of the talk's video. */
export const STEPS = 60

/** The samples each reading looks back over, a power of two. */
export const WINDOW = 2048

/** The samples from one reading to the next. */
export const HOP = DECODED_RATE / STEPS

/** The frequency in Hz a spectrum's center reads as fully bright at. */
const BRIGHT = 4000

/**
 * The spectrum of one window at a time, shaped and weighed as the live
 * microphone's `AnalyserNode` reads it, its arrays made once and written over
 * by each reading.
 */
class Spectrum {
  readonly #cos = Float64Array.from({ length: WINDOW / 2 }, (_, k) => Math.cos((2 * Math.PI * k) / WINDOW))
  readonly #imag = new Float64Array(WINDOW)
  readonly #real = new Float64Array(WINDOW)
  readonly #sin = Float64Array.from({ length: WINDOW / 2 }, (_, k) => -Math.sin((2 * Math.PI * k) / WINDOW))
  /** A Blackman window. */
  readonly #taper = Float64Array.from({ length: WINDOW }, (_, n) =>
    0.42 - 0.5 * Math.cos((2 * Math.PI * n) / WINDOW) + 0.08 * Math.cos((4 * Math.PI * n) / WINDOW))

  /**
   * The power-weighted mean frequency of the window ending at sample `to`, as a
   * share of `BRIGHT`, and one half where the window is silent.
   */
  center(samples: Float32Array, to: number): number {
    for (let n = 0; n < WINDOW; n++) {
      this.#real[n] = (samples[to - WINDOW + n] ?? 0) * this.#taper[n]!
      this.#imag[n] = 0
    }
    this.#transform()
    let weighted = 0
    let total = 0
    for (let bin = 0; bin < WINDOW / 2; bin++) {
      const power = this.#real[bin]! ** 2 + this.#imag[bin]! ** 2
      weighted += bin * power
      total += power
    }
    return total ? clamp((weighted / total) * (DECODED_RATE / WINDOW / BRIGHT)) : 0.5
  }

  /**
   * Puts each sample at the index its own index reads as with the bits
   * reversed, the order the butterflies start from.
   */
  #reorder(): void {
    const real = this.#real
    for (let i = 1, j = 0; i < WINDOW; i++) {
      let bit = WINDOW >> 1
      for (; j & bit; bit >>= 1) j ^= bit
      j |= bit
      if (i < j) {
        const held = real[i]!
        real[i] = real[j]!
        real[j] = held
      }
    }
  }

  /** A radix-2 Fourier transform of the real samples, in place. */
  #transform(): void {
    this.#reorder()
    const real = this.#real
    const imag = this.#imag
    for (let size = 2; size <= WINDOW; size <<= 1) {
      const half = size >> 1
      const stride = WINDOW / size
      for (let start = 0; start < WINDOW; start += size) {
        for (let k = 0; k < half; k++) {
          const a = start + k
          const b = a + half
          const cos = this.#cos[k * stride]!
          const sin = this.#sin[k * stride]!
          const r = real[b]! * cos - imag[b]! * sin
          const i = real[b]! * sin + imag[b]! * cos
          real[b] = real[a]! - r
          imag[b] = imag[a]! - i
          real[a] = real[a]! + r
          imag[a] = imag[a]! + i
        }
      }
    }
  }
}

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
 * Measures the window ending at each step of a share. As in the live talk, the
 * level spans −50 to −10 dBFS and the brightness is the spectrum's center of
 * power, scaled to 4 kHz.
 */
export function measured({ lead, samples }: Share): Heard {
  const spectrum = new Spectrum()
  const heard = blank(Math.ceil((samples.length - lead) / HOP))
  for (let k = 0; k < heard.level.length; k++) {
    const to = lead + k * HOP
    const power = energy(samples, to - WINDOW, to)
    heard.level[k] = clamp((10 * Math.log10(power / WINDOW + 1e-12) + 50) / 40)
    heard.bright[k] = spectrum.center(samples, to)
    heard.power[k] = energy(samples, to, to + HOP) / Math.min(HOP, samples.length - to)
  }
  return heard
}
