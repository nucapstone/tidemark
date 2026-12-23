import { clamp } from '@tidemark/kit/drawing'

import type { Voice } from '../../../../classroom/presentations/corner/rings.ts'
import { DECODED_RATE, HOP, type Heard, RANGE, STEPS, type Share, WINDOW, blank } from './measure.ts'

/**
 * A voice off the recording, read at any moment of it once `loaded` settles.
 */
export interface Recorded extends Voice {
  every: number
  loaded: Promise<void>
  ready: boolean
  spans: NonNullable<Voice['spans']>
}

/**
 * One slide's take: the second its speaker lands, its loudness in decibels
 * relative to the file, and the second its rings show from, where that is after
 * its voice starts.
 */
export interface Take {
  lands: number
  loudness: number
  shown?: number
}

/** The decibels a take reads under its own loudness until its speaker lands. */
const RISE = 9

/** The seconds after the landing over which a take climbs evenly to its loudness. */
const RISING = 2

/** The steps one message to the worker measures, ten seconds of the recording. */
const SHARE = 600

/**
 * Each recording by its address, fetched and decoded once for every reader, its
 * samples dropped once measured.
 */
const copies = new Map<string, Promise<Heard>>()

/**
 * Measures `samples` in a worker, posting the next share as each one is
 * answered, so the page's own thread copies one share at a time.
 */
async function measuring(samples: Float32Array): Promise<Heard> {
  const heard = blank(Math.ceil(samples.length / HOP))
  const worker = new Worker(new URL('./measure.worker.ts', import.meta.url), { type: 'module' })
  let step = 0
  const post = (): void => {
    const lead = Math.min(step * HOP, WINDOW)
    const share: Share = { lead: lead, samples: samples.slice(step * HOP - lead, (step + SHARE) * HOP) }
    worker.postMessage(share, [share.samples.buffer])
  }
  try {
    await new Promise((resolve, reject) => {
      worker.addEventListener('error', reject)
      worker.addEventListener('message', ({ data }: MessageEvent<Heard>) => {
        heard.bright.set(data.bright, step)
        heard.level.set(data.level, step)
        heard.power.set(data.power, step)
        step += SHARE
        if (step < heard.level.length) post()
        else resolve(heard)
      })
      post()
    })
  } finally {
    worker.terminate()
  }
  return heard
}

/**
 * The decibels to add to the file's level at `at` seconds, and zero where no
 * take is given.
 */
const decibels = (at: number, take?: Take): number =>
  take ? take.loudness - RISE * clamp(1 - (at - take.lands) / RISING) : 0

/** Fetches `source`, decodes its one channel, and measures it. */
async function decode(source: string): Promise<Heard> {
  const response = await fetch(source)
  const context = new OfflineAudioContext(1, 1, DECODED_RATE)
  const buffer = await context.decodeAudioData(await response.arrayBuffer())
  return measuring(buffer.getChannelData(0))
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
 * frame rate. Each span is read at the loudness of the take in `takes` at the
 * same index. The player keeps its own output, and a browser with no decoder
 * shows the portrait at rest. Nothing connects to the microphone.
 */
export function recordedVoice(
  audio: HTMLAudioElement,
  spoken: readonly (readonly number[])[],
  takes: readonly Take[] = []
): Recorded | undefined {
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
    spans: spoken.map(([from, to], index) => ({ from: from!, shown: takes[index]?.shown ?? from!, to: to! })),

    read(at = audio.currentTime) {
      const step = Math.round(at * STEPS)
      const index = spoken.findIndex(([from, to]) => at >= from! && at < to!)
      const target = index < 0 ? 0 : clamp((heard?.level[step] ?? 0) + decibels(at, takes[index]) / RANGE)
      this.level += (target - this.level) * (target > this.level ? 0.6 : 0.18)
      if (this.level >= 0.05) this.bright = heard?.bright[step] ?? 0.5
    }
  }
  return voice
}
