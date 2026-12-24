/**
 * Slide 6's veil as a still on its plate. Its picture is drawn and encoded in a
 * worker, once for each color scheme, ahead of the slide where a player readies
 * it.
 */
import { type Box, node } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import type * as site from '../../stage/site.ts'
import type { Mark } from './data-dots.ts'
import { type Drawn, type Veil, inked, ringsIn } from './data-veil.ts'
import { idle } from './residual-grain.ts'

/**
 * Each picture's address by what it is drawn from.
 */
const PICTURES = new Map<string, Promise<string>>()

/**
 * The color scheme a picture was last readied in.
 */
const READIED: { dark?: boolean } = {}

/**
 * Whether the page stands in the dark scheme, which its `color-scheme` follows.
 * Reading a class forces no style.
 */
const darkened = (): boolean => document.documentElement.classList.contains('dark')

/**
 * The `veil` as a PNG drawn on the page's own canvas.
 */
const drawnHere = (veil: Veil): Promise<Blob> =>
  new Promise((done, fail) => {
    const canvas = inked((width, height) => Object.assign(document.createElement('canvas'), { height, width }), veil)
    if (canvas) canvas.toBlob(blob => (blob ? done(blob) : fail(new Error('The veil was not encoded'))))
    else fail(new Error('The veil was not drawn'))
  })

/**
 * The `veil` as a PNG drawn in a worker of its own.
 */
const drawnAside = (veil: Veil): Promise<Blob> =>
  new Promise((done, fail) => {
    const worker = new Worker(new URL('./data-veil.worker.ts', import.meta.url), { type: 'module' })
    const answered = (blob?: Blob): void => {
      worker.terminate()
      if (blob) done(blob)
      else fail(new Error('The veil was not drawn'))
    }
    worker.addEventListener('message', ({ data }: MessageEvent<Blob | undefined>) => answered(data))
    worker.addEventListener('error', () => answered())
    // The page sizes the canvas the veil is drawn on and hands it over whole.
    const [, , width, height] = veil.panel
    const canvas = new OffscreenCanvas(2 * width, 2 * height)
    worker.postMessage({ canvas, veil } satisfies Drawn, [canvas])
  })

/**
 * The address of the `veil`'s picture, drawn the first time it is asked for, or
 * empty where neither a worker nor the page can draw it.
 */
function pictured(veil: Veil): Promise<string> {
  const { box, color, marks, panel, shore } = veil
  const key = JSON.stringify([box, color, marks.map(mark => [mark.gap, mark.x, mark.y]), panel, shore])
  let held = PICTURES.get(key)
  if (!held) {
    const aside = 'Worker' in globalThis && 'OffscreenCanvas' in globalThis
    const drawn = aside ? drawnAside(veil).catch(() => drawnHere(veil)) : drawnHere(veil)
    held = drawn.then(
      blob => URL.createObjectURL(blob),
      () => {
        PICTURES.delete(key)
        return ''
      }
    )
    PICTURES.set(key, held)
  }
  return held
}

/**
 * The land's fill on slide 6 in the page's color scheme, read off a land of its
 * own before the slide is built.
 */
function ground(): string {
  const probe = node('svg', { 'aria-hidden': 'true', class: 'tk-slide tk-data', height: 0, width: 0 }, document.body)
  const color = getComputedStyle(node('path', { class: 'tk-dt-shore' }, probe)).fill
  probe.remove()
  return color
}

/**
 * The `shore` with the points on its western edge, where the land's data ends,
 * carried out to `west`.
 */
export function carriedWest(shore: string, west: number): string {
  const rings = ringsIn(shore)
  const edge = rings.reduce((low, ring) => ring.reduce((a, [x]) => Math.min(a, x), low), Infinity)
  return rings.map(ring => `M${ring.map(([x, y]) => `${x === edge ? west : x},${y}`).join('L')}Z`).join('')
}

/**
 * Draws the veil's picture in the next idle stretch, once for each color scheme,
 * from what `shaped` returns, so the slide finds it drawn.
 */
export async function veilAhead(shaped: () => Omit<Veil, 'color'>): Promise<void> {
  const dark = darkened()
  if (dark === READIED.dark) return
  READIED.dark = dark
  await idle()
  const color = ground()
  if (color) await pictured({ ...shaped(), color })
}

/**
 * The veil over `panel` on a plate fitted to `box`, set as a still in each
 * scheme, since a blurred mask over the whole coast would be painted again on
 * every frame a swath lands.
 */
export function veilOf(
  sc: Scene,
  ch: site.Plated,
  land: Element,
  marks: readonly Mark[],
  { ashore, box, panel }: { ashore: number; box: Box; panel: Box }
): () => void {
  const [x, y, width] = panel
  // The image's own viewport cuts the picture at `ashore`, at the scale its width sets.
  const height = ashore - (y - box[1])
  const still = sc.el(
    'image',
    { height, preserveAspectRatio: 'xMinYMin slice', width, x: x - box[0], y: y - box[1] },
    ch.world
  )
  let drawn: boolean | undefined
  const laid = async (dark: boolean, veil: Veil): Promise<void> => {
    const address = await pictured(veil)
    // A scheme turned since then asks for its own picture.
    if (address && dark === drawn) still.setAttribute('href', address)
  }
  return () => {
    const dark = darkened()
    if (dark === drawn) return
    const color = getComputedStyle(land).fill
    if (!color) return
    drawn = dark
    void laid(dark, { box, color, marks, panel, shore: land.getAttribute('d')! })
  }
}
