import { DECODED_RATE, HOP, STEPS } from './measure.ts'

/** The steps one message to the worker measures, ten seconds of the recording. */
const SHARE = 600

/**
 * Each recording's mean squares by its address, fetched and decoded once for
 * every reader, its samples dropped once measured.
 */
const copies = new Map<string, Promise<Float32Array>>()

/**
 * Measures `samples` in a worker, posting the next share as each one is
 * answered, so the page's own thread copies one share at a time.
 */
async function measuring(samples: Float32Array): Promise<Float32Array> {
  const power = new Float32Array(Math.ceil(samples.length / HOP))
  const worker = new Worker(new URL('./measure.worker.ts', import.meta.url), { type: 'module' })
  let step = 0
  const post = (): void => {
    const share = samples.slice(step * HOP, (step + SHARE) * HOP)
    worker.postMessage(share, [share.buffer])
  }
  try {
    await new Promise((resolve, reject) => {
      worker.addEventListener('error', reject)
      worker.addEventListener('message', ({ data }: MessageEvent<Float32Array>) => {
        power.set(data, step)
        step += SHARE
        if (step < power.length) post()
        else resolve(power)
      })
      post()
    })
  } finally {
    worker.terminate()
  }
  return power
}

/** Fetches `source`, decodes its one channel, and measures it. */
async function decode(source: string): Promise<Float32Array> {
  const response = await fetch(source)
  const context = new OfflineAudioContext(1, 1, DECODED_RATE)
  const buffer = await context.decodeAudioData(await response.arrayBuffer())
  return measuring(buffer.getChannelData(0))
}

/** The copy of the recording at `source`, a failed one dropped for the next reader. */
function decoded(source: string): Promise<Float32Array> {
  const address = new URL(source, location.href).href
  let copy = copies.get(address)
  if (!copy) {
    copy = decode(address)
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
  const power = await decoded(source)
  const width = STEPS / perSecond
  return Float32Array.from({ length: Math.ceil(power.length / width) }, (_, index) => {
    const span = power.subarray(index * width, (index + 1) * width)
    let sum = 0
    for (const step of span) sum += step
    return Math.sqrt(sum / span.length)
  })
}
