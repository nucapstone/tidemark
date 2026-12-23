import { clamp } from '@tidemark/kit/drawing'

import type { Voice } from '../../../../classroom/presentations/corner/rings.ts'

/** Samples per second the recording is decoded at, as the talk's video read it. */
const DECODED_RATE = 48_000

/** Readings of the voice per second, one for each frame of the talk's video. */
const STEPS = 60

/** The samples each reading looks back over. */
const WINDOW = 2048

/**
 * The recording reduced to one entry a step: how loud and how bright the window
 * ending there is, and the mean square of the step that opens there.
 */
interface Heard {
  bright: Float32Array
  level: Float32Array
  power: Float32Array
}

/**
 * A voice off the recording, read at any moment of it once `loaded` settles.
 */
export interface Recorded extends Voice {
  every: number
  loaded: Promise<void>
  ready: boolean
}

/**
 * Each recording by its address, fetched and decoded once for every reader, its
 * samples dropped once measured.
 */
const copies = new Map<string, Promise<Heard>>()

/** The sum of the squares of the samples from `from` to `to`, silent outside them. */
function energy(samples: Float32Array, from: number, to: number): number {
  let power = 0
  for (let n = Math.max(0, from); n < Math.min(to, samples.length); n++) power += samples[n]! ** 2
  return power
}

/**
 * Measures the window ending at each step. As in the original talk, the level
 * spans −50 to −10 dBFS and the brightness follows the difference power
 * relative to the signal power, scaled to 4 kHz.
 */
function measured(samples: Float32Array): Heard {
  const hop = DECODED_RATE / STEPS
  const scale = DECODED_RATE / (2 * Math.PI * 4000)
  const steps = Math.ceil(samples.length / hop)
  const heard = { bright: new Float32Array(steps), level: new Float32Array(steps), power: new Float32Array(steps) }
  for (let k = 0; k < steps; k++) {
    const to = k * hop
    const power = energy(samples, to - WINDOW, to)
    let difference = 0
    for (let n = Math.max(1, to - WINDOW + 1); n < to; n++) difference += (samples[n]! - samples[n - 1]!) ** 2
    heard.level[k] = clamp((10 * Math.log10(power / WINDOW + 1e-12) + 50) / 40)
    heard.bright[k] = power ? clamp(scale * Math.sqrt(difference / power)) : 0.5
    heard.power[k] = energy(samples, to, to + hop) / Math.min(hop, samples.length - to)
  }
  return heard
}

/** Fetches `source`, decodes its one channel, and measures it. */
async function decode(source: string): Promise<Heard> {
  const response = await fetch(source)
  const context = new OfflineAudioContext(1, 1, DECODED_RATE)
  const buffer = await context.decodeAudioData(await response.arrayBuffer())
  return measured(buffer.getChannelData(0))
}

/** The copy of the recording at `source`, a failed one dropped for the next reader. */
function decoded(source: string): Promise<Heard> {
  const address = new URL(source, location.href).href
  let copy = copies.get(address)
  if (!copy) {
    copy = decode(source)
    copies.set(address, copy)
    copy.catch(() => copies.delete(address))
  }
  return copy
}

/**
 * The root mean square of each `1 / perSecond` seconds of the recording at
 * `source`, or `undefined` where the browser has no decoder.
 */
export async function loudness(perSecond: number, source: string): Promise<Float32Array | undefined> {
  if (typeof OfflineAudioContext === 'undefined') return undefined
  const { power } = await decoded(source)
  const width = STEPS / perSecond
  return Float32Array.from({ length: Math.ceil(power.length / width) }, (_, index) => {
    const span = power.subarray(index * width, (index + 1) * width)
    let sum = 0
    for (const step of span) sum += step
    return Math.sqrt(sum / span.length)
  })
}

/**
 * Reads a decoded copy of the player's file, silent outside the spans of
 * seconds in `spoken`, so a moment reads the same in every browser and at every
 * frame rate. The player keeps its own output, and a browser with no decoder
 * shows the portrait at rest. Nothing connects to the microphone.
 */
export function recordedVoice(audio: HTMLAudioElement, spoken: readonly (readonly number[])[]): Recorded | undefined {
  const source = audio.currentSrc
  if (!source || typeof OfflineAudioContext === 'undefined') return undefined
  let heard: Heard | undefined
  const load = async (): Promise<void> => {
    try {
      heard = await decoded(source)
      voice.ready = true
    } catch {
      // A file that will not decode leaves silence, and the player reports its own failure.
    }
  }
  const voice: Recorded = {
    bright: 0.5,
    every: 1 / STEPS,
    level: 0,
    loaded: Promise.resolve().then(load),
    pitch: 0.5,
    ready: false,

    read(at = audio.currentTime) {
      const step = Math.round(at * STEPS)
      const speaking = spoken.some(([from, to]) => at >= from! && at < to!)
      const target = speaking ? (heard?.level[step] ?? 0) : 0
      this.level += (target - this.level) * (target > this.level ? 0.6 : 0.18)
      this.bright = heard?.bright[step] ?? 0.5
    }
  }
  return voice
}
