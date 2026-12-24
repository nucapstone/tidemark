/**
 * A picture encoded as a PNG in a worker, or on the page where it has no
 * workers or the worker gives none.
 */

/**
 * The PNG the worker that `start` makes answers `message` with, handed what
 * `transfer` lists. The worker ends with its answer.
 */
export const asked = (start: () => Worker, message: unknown, transfer: Transferable[]): Promise<Blob> =>
  new Promise((done, fail) => {
    const worker = start()
    const answered = (blob?: Blob | null): void => {
      worker.terminate()
      if (blob) done(blob)
      else fail(new Error('The worker made no picture'))
    }
    worker.addEventListener('message', ({ data }: MessageEvent<Blob | null | undefined>) => answered(data))
    worker.addEventListener('error', () => answered())
    worker.postMessage(message, transfer)
  })

/**
 * The page's own `canvas` as a PNG.
 */
export const encoded = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((done, fail) => {
    canvas.toBlob(blob => {
      if (blob) done(blob)
      else fail(new Error('The canvas was not encoded'))
    })
  })

/**
 * The PNG from `there`, a worker's, or from `here` on the page.
 */
export async function offPage(there: () => Promise<Blob>, here: () => Promise<Blob>): Promise<Blob> {
  if (!('Worker' in globalThis && 'OffscreenCanvas' in globalThis)) return here()
  try {
    return await there()
  } catch {
    return here()
  }
}
