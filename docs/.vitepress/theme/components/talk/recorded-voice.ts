import { clamp } from '@tidemark/kit/drawing'

import type { Voice } from '../../../../classroom/presentations/corner/rings.ts'

/**
 * A copy of the player's own sound, where the browser can supply one.
 */
interface Player extends HTMLAudioElement {
  captureStream?: () => MediaStream
  mozCaptureStream?: () => MediaStream
}

/** Samples per second of a decoded copy, holding ten minutes in about 20 MB. */
const DECODED_RATE = 8000

/**
 * Each recording by its address, fetched and decoded once for every reader of
 * its samples.
 */
const copies = new Map<string, Promise<Float32Array>>()

/**
 * Reads the previous 2048 samples of the recording at 48 kHz, or the same span
 * at another rate. As in the original talk, the level spans −50 to −10 dBFS and
 * the brightness follows the difference power relative to the signal power,
 * scaled to 4 kHz.
 */
function measured(fill: (samples: Float32Array<ArrayBuffer>) => void, sampleRate: number, size: number): Voice {
  const samples = new Float32Array(size)
  const scale = sampleRate / (2 * Math.PI * 4000)
  return {
    bright: 0.5,
    level: 0,
    pitch: 0.5,

    read() {
      fill(samples)
      let power = 0
      let difference = 0
      for (let k = 0; k < samples.length; k++) {
        power += samples[k]! ** 2
        if (k > 0) difference += (samples[k]! - samples[k - 1]!) ** 2
      }
      const target = clamp((10 * Math.log10(power / samples.length + 1e-12) + 50) / 40)
      this.level += (target - this.level) * (target > this.level ? 0.6 : 0.18)
      this.bright = power ? clamp(scale * Math.sqrt(difference / power)) : 0.5
    }
  }
}

/** Fetches `source` and decodes its one channel at the decoding rate. */
async function decode(source: string): Promise<Float32Array> {
  const response = await fetch(source)
  const context = new OfflineAudioContext(1, 1, DECODED_RATE)
  const buffer = await context.decodeAudioData(await response.arrayBuffer())
  return buffer.getChannelData(0)
}

/** The copy of the recording at `source`, a failed one dropped for the next reader. */
function decoded(source: string): Promise<Float32Array> {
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
  const samples = await decoded(source)
  const width = DECODED_RATE / perSecond
  return Float32Array.from({ length: Math.ceil(samples.length / width) }, (_, index) => {
    const span = samples.subarray(index * width, (index + 1) * width)
    let power = 0
    for (const sample of span) power += sample ** 2
    return Math.sqrt(power / span.length)
  })
}

/**
 * Reads a decoded copy of the player's file at its playhead, for a browser that
 * cannot copy the player's stream. The player keeps its own output, since
 * WebKit hands Web Audio only silence for a WebM element and ignores the mute
 * of an element routed through it.
 */
function decodedVoice(audio: HTMLAudioElement): { close: () => void; voice: Voice } | undefined {
  const source = audio.currentSrc
  if (!source) return undefined
  let recording: Float32Array | undefined
  const read = async (): Promise<void> => {
    try {
      recording = await decoded(source)
    } catch {
      // A file that will not decode leaves silence, and the player reports its own failure.
    }
  }
  void read()
  const fill = (samples: Float32Array): void => {
    const from = Math.round(audio.currentTime * DECODED_RATE) - samples.length
    for (let k = 0; k < samples.length; k++) samples[k] = recording?.[from + k] ?? 0
  }
  return { close: () => {}, voice: measured(fill, DECODED_RATE, Math.round((DECODED_RATE * 2048) / 48_000)) }
}

/**
 * Reads only the recording, with no connection to the microphone. The player
 * sounds through its own element in every browser, and a browser with neither
 * capture nor a decoder shows the portrait at rest.
 */
export function recordedVoice(audio: Player): { close: () => void; voice: Voice } | undefined {
  const capture = audio.captureStream ?? audio.mozCaptureStream
  if (!capture) return decodedVoice(audio)
  let stream: MediaStream | undefined
  let context: AudioContext | undefined
  let stopWaiting: (() => void) | undefined
  const close = (): void => {
    stopWaiting?.()
    for (const track of stream?.getTracks() ?? []) track.stop()
    void context?.close()
    context = undefined
  }
  try {
    const copy = capture.call(audio)
    stream = copy
    context = new AudioContext()
    if (context.state === 'suspended') void context.resume()
    const analyser = new AnalyserNode(context, { fftSize: 2048 })
    if (copy.getTracks().length > 0) context.createMediaStreamSource(copy).connect(analyser)
    else {
      // A play press can come before the browser has loaded the audio track.
      const added = (): void => {
        try {
          context?.createMediaStreamSource(copy).connect(analyser)
        } catch {
          close()
        }
      }
      copy.addEventListener('addtrack', added, { once: true })
      stopWaiting = () => {
        copy.removeEventListener('addtrack', added)
      }
    }
    const fill = (samples: Float32Array<ArrayBuffer>): void => {
      analyser.getFloatTimeDomainData(samples)
    }
    return { close, voice: measured(fill, analyser.context.sampleRate, analyser.fftSize) }
  } catch {
    close()
    return undefined
  }
}
