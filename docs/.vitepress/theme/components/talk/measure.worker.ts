/**
 * Measures each share of the recording posted to it, off the page's thread.
 */
import { type Share, measured } from './measure.ts'

self.addEventListener('message', ({ data }: MessageEvent<Share>) => {
  const heard = measured(data)
  self.postMessage(heard, { transfer: [heard.bright.buffer, heard.level.buffer, heard.power.buffer] })
})
