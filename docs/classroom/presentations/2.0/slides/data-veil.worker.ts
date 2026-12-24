/**
 * The worker that draws and encodes slide 6's veil off the page's main thread,
 * answering each `Drawn` posted to it with a PNG, or with nothing where it
 * makes none.
 */
import { type Drawn, inked } from './data-veil.ts'

const answer = async ({ canvas, veil }: Drawn): Promise<void> => {
  // The veil is drawn on the canvas handed over, and its cuts on one like it.
  const sheets = [canvas]
  const drawn = inked((width, height) => sheets.pop() ?? new OffscreenCanvas(width, height), veil)
  postMessage(await drawn?.convertToBlob())
}

addEventListener('message', ({ data }: MessageEvent<Drawn>) => void answer(data).catch(() => postMessage(null)))
