/**
 * The worker that encodes slide 7's grain off the page's main thread, answering
 * each raster's pixels posted to it with a PNG, or with nothing where it makes
 * none.
 */
import type { Specks } from './residual-grain.ts'

const answer = async ({ data, height, width }: Specks): Promise<void> => {
  const canvas = new OffscreenCanvas(width, height)
  const pen = canvas.getContext('2d')
  pen?.putImageData(new ImageData(data, width, height), 0, 0)
  postMessage(pen ? await canvas.convertToBlob() : undefined)
}

addEventListener('message', ({ data }: MessageEvent<Specks>) => void answer(data).catch(() => postMessage(null)))
