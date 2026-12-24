/**
 * The grain over slide 7's ground: two octaves of fractal noise as specks of
 * the page's ink, rastered once and drifting 6 units a second. The take into
 * the slide lays a grain of its own over the whole stage, rastered here too.
 * A worker cannot draw an SVG, so the page draws the noise, one tile to a
 * frame, and a worker encodes slide 7's raster.
 */
import type { Scene } from '../../beats/scene.ts'
import { seeded } from '../../stage/random.ts'
import * as schemas from '../../stage/schemas.ts'
import { asked, encoded, offPage } from './aside.ts'
import { SAID } from './residual-said.ts'

/**
 * The raster, once one has been asked for.
 */
export interface Still {
  address?: Promise<string>
}

/**
 * A raster's pixels, as posted to the worker that encodes them.
 */
export type Specks = Pick<ImageData, 'data' | 'height' | 'width'>

/**
 * A field of noise to raster: its seed, the units it covers, and its pixels to
 * a unit across and down.
 */
interface Field {
  across: number
  down: number
  seed: number
  tall: number
  wide: number
}

/**
 * The take's grain and the size in pixels it was last asked for at.
 */
interface Wash {
  canvas?: HTMLCanvasElement | undefined
  size?: string
}

/**
 * Units a second the grain drifts.
 */
const DRIFT = 6

/**
 * Pixels per unit of the raster, which decide where the noise is read.
 */
const RATIO = 1.25

/**
 * The noise's seed.
 */
const SEED = Math.floor(seeded(7)() * 1000)

/**
 * Each layer's width and height in CSS pixels, as last laid out.
 */
const SIZES = new WeakMap<Element, [number, number]>()

/**
 * The raster every drawing of the slide shares.
 */
const STILL: Still = {}

/**
 * The seed of the noise in the take's grain.
 */
export const TAKE_SEED = 7

/**
 * The pixels across and down one tile of a raster, which keeps each idle
 * stretch's filtering short.
 */
const TILE = 250

/**
 * The last turn given out on the page's main thread.
 */
const TURNS: { last?: Promise<unknown> } = {}

/**
 * The raster of the take's grain, for one size of stage at a time.
 */
const WASH: Wash = {}

/**
 * The units after which the drift starts over, which the raster holds off the
 * stage's left.
 */
const WRAP = 400

/**
 * The raster's width in units.
 */
const WIDE = schemas.W + WRAP

/**
 * Draws the tiles of `field` from the `k`th on through `pen`, one to a frame,
 * for as long as they are `wanted`.
 */
async function drawn(
  field: Field,
  k: number,
  pen: CanvasRenderingContext2D | null,
  wanted: () => boolean
): Promise<void> {
  const [width, height] = pixels(field)
  const across = Math.ceil(width / TILE)
  if (!wanted() || k === across * Math.ceil(height / TILE)) return
  const left = (k % across) * TILE
  const top = Math.floor(k / across) * TILE
  const image = new Image()
  await new Promise(done => {
    image.addEventListener('load', done, { once: true })
    image.src = `data:image/svg+xml,${encodeURIComponent(tile(field, left, top))}`
  })
  await turn()
  pen?.drawImage(image, left, top)
  // A canvas puts its draws off until it is read, so this read draws the tile in this turn.
  pen?.getImageData(0, 0, 1, 1)
  await drawn(field, k + 1, pen, wanted)
}

/**
 * Resolves in the page's next idle stretch, or in a turn of its own where the
 * browser reports none.
 */
export const idle = (): Promise<unknown> =>
  new Promise(done => {
    if ('requestIdleCallback' in globalThis) requestIdleCallback(done, { timeout: 500 })
    else setTimeout(done)
  })

/**
 * Masks `specks` with the raster at `address` and lays them in `wash`, so
 * nothing on screen is restyled once the raster arrives.
 */
async function masked(address: Promise<string>, specks: HTMLElement, wash: HTMLElement): Promise<void> {
  specks.style.maskImage = `url(${await address})`
  wash.append(specks)
}

/**
 * Resolves in the idle stretch after a frame of its own, so the tiles of both
 * rasters and the read of one fall in separate frames.
 */
const turn = (): Promise<unknown> =>
  (TURNS.last = Promise.resolve(TURNS.last)
    .then(() => new Promise(requestAnimationFrame))
    .then(idle))

/**
 * A canvas of the whole of `field`, clear but for white specks, or of the
 * tiles drawn before it stops being `wanted`.
 */
async function noise(field: Field, wanted: () => boolean = () => true): Promise<HTMLCanvasElement> {
  const [width, height] = pixels(field)
  const canvas = Object.assign(document.createElement('canvas'), { height: height, width: width })
  await drawn(field, 0, canvas.getContext('2d', { willReadFrequently: true }), wanted)
  return canvas
}

/**
 * The pixels across and down the raster of `field`.
 */
function pixels({ across, down, tall, wide }: Field): [number, number] {
  return [Math.round(wide * across), Math.round(tall * down)]
}

/**
 * The address of slide 7's whole raster, which masks a fill of any ink.
 */
async function raster(): Promise<string> {
  const canvas = await noise({ across: RATIO, down: RATIO, seed: SEED, tall: schemas.H, wide: WIDE })
  return URL.createObjectURL(
    await offPage(
      () => sent(canvas),
      () => encoded(canvas)
    )
  )
}

/**
 * The screen's pixels across and down `layer`, whose size is read once and then
 * again only as it changes.
 */
function screened(layer: Element): [number, number] {
  let size = SIZES.get(layer)
  if (!size?.[0]) {
    const laid = (): [number, number] => [layer.clientWidth, layer.clientHeight]
    size = laid()
    if ('ResizeObserver' in globalThis) {
      // An observer's callback runs after layout, so its read forces none.
      if (!SIZES.has(layer)) new ResizeObserver(() => SIZES.set(layer, laid())).observe(layer)
      SIZES.set(layer, size)
    }
  }
  return [Math.round(size[0] * devicePixelRatio), Math.round(size[1] * devicePixelRatio)]
}

/**
 * The `canvas` as a PNG encoded in a worker, which is handed its pixels.
 */
async function sent(canvas: HTMLCanvasElement): Promise<Blob> {
  await turn()
  const { data, height, width } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  return asked(
    () => new Worker(new URL('./residual-grain.worker.ts', import.meta.url), { type: 'module' }),
    { data, height, width } satisfies Specks,
    [data.buffer]
  )
}

/**
 * An SVG of the noise of `field` in the tile whose corner is at the pixel
 * `left` and `top`. The filter covers that tile alone, and reads the noise in
 * the drawing's units, so the tiles join into one field.
 */
function tile(field: Field, left: number, top: number): string {
  const [all, down] = pixels(field)
  const width = Math.min(TILE, all - left)
  const height = Math.min(TILE, down - top)
  const [x, y] = [left / field.across, top / field.down]
  const [wide, tall] = [width / field.across, height / field.down]
  const region = `x="${x}" y="${y}" width="${wide}" height="${tall}"`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${wide} ${tall}" preserveAspectRatio="none">` +
    `<filter id="g" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" ${region} color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${field.seed}" result="noise"/>` +
    '<feColorMatrix in="noise" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.6 0 -0.55" result="alpha"/>' +
    '<feFlood flood-color="white" result="ink"/><feComposite in="ink" in2="alpha" operator="in"/></filter>' +
    `<rect ${region} filter="url(#g)"/></svg>`
  )
}

/**
 * Rasters the take's grain at `width` by `height` pixels, and keeps it. Asking
 * for another size stops the drawing and drops the raster.
 */
async function washed(width: number, height: number): Promise<void> {
  const size = `${width}x${height}`
  WASH.size = size
  WASH.canvas = undefined
  const wanted = (): boolean => WASH.size === size
  const field = { across: width / schemas.W, down: height / schemas.H, seed: TAKE_SEED }
  const canvas = await noise({ ...field, tall: schemas.H, wide: schemas.W }, wanted)
  if (wanted()) WASH.canvas = canvas
}

/**
 * Lays the grain over the drawing's ground, on a layer of its own beneath the
 * drawing, so the drift repaints nothing. The painter it returns sets the drift
 * at `now` seconds into the take, counted from the first word.
 */
export function grain(sc: Scene, still: Still = STILL): (now: number) => void {
  const wash = document.createElement('div')
  wash.className = 'tk-grain'
  wash.style.cssText = 'position:absolute;inset:0;overflow:hidden;opacity:0.05;pointer-events:none'
  const specks = document.createElement('div')
  specks.style.cssText = `position:absolute;top:0;bottom:0;left:${(-100 * WRAP) / schemas.W}%;width:${(100 * WIDE) / schemas.W}%;background:var(--tm-ink);mask-size:100% 100%;will-change:transform`
  sc.svg.before(wash)
  void masked(rasterAhead(still), specks, wash)
  return now => {
    const drifted = (DRIFT * Math.max(0, now - SAID.each)) % WRAP
    specks.style.transform = `translateX(${((100 * drifted) / WIDE).toFixed(3)}%)`
  }
}

/**
 * The raster's address, drawing it from the first call on, so a player can have
 * it ready before the slide first shows.
 */
export function rasterAhead(still: Still = STILL): Promise<string> {
  return (still.address ??= raster())
}

/**
 * Starts the raster of the take's grain at the screen's pixels across `layer`,
 * a slide's layer on the stage, unless that size is rastered or under way.
 */
export function washAhead(layer: Element | null = document.querySelector('.tk-layer')): void {
  if (!layer) return
  const [width, height] = screened(layer)
  if (width && height && WASH.size !== `${width}x${height}`) void washed(width, height)
}

/**
 * The take's grain where it has been rastered at the screen's pixels across
 * `layer`.
 */
export function washAt(layer: Element): HTMLCanvasElement | undefined {
  return WASH.size === screened(layer).join('x') ? WASH.canvas : undefined
}
