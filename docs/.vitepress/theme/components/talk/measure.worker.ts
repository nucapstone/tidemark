/**
 * Measures each share of the recording posted to it, off the page's thread.
 */
import { measured } from './measure.ts'

self.addEventListener('message', ({ data }: MessageEvent<Float32Array>) => {
  const power = measured(data)
  self.postMessage(power, { transfer: [power.buffer] })
})
