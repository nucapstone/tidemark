/**
 * The grain over slide 7's ground, as the talk's video draws it: two octaves
 * of fractal noise as specks of the page's ink, rastered once and drifting 6
 * units a second.
 */
import type { Scene } from '../../beats/scene.ts'
import { seeded } from '../../stage/random.ts'
import * as schemas from '../../stage/schemas.ts'
import { SAID } from './residual-said.ts'

/**
 * The raster, once one has been asked for.
 */
export interface Still {
  address?: Promise<string>
}

/**
 * Units a second the grain drifts.
 */
const DRIFT = 6

/**
 * Pixels per unit of the video's raster, which decide where the noise is read.
 */
const RATIO = 1.25

/**
 * The noise's seed.
 */
const SEED = Math.floor(seeded(7)() * 1000)

/**
 * The raster every drawing of the slide shares.
 */
const STILL: Still = {}

/**
 * The units one tile of the raster covers, few enough that a machine four times
 * slower than a desktop draws one well inside a frame.
 */
const TILE = { tall: 100, wide: 100 } as const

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
 * Draws the tiles from the `k`th on through `pen`, one to each idle stretch.
 */
async function drawn(pen: CanvasRenderingContext2D | null, k: number): Promise<void> {
  const across = WIDE / TILE.wide
  if (k === (across * schemas.H) / TILE.tall) return
  const left = (k % across) * TILE.wide
  const top = Math.floor(k / across) * TILE.tall
  const image = new Image()
  await new Promise(done => {
    image.addEventListener('load', done, { once: true })
    image.src = `data:image/svg+xml,${encodeURIComponent(tile(left, top))}`
  })
  await idle()
  pen?.drawImage(image, left * RATIO, top * RATIO)
  // A canvas puts its draws off until it is read, so this read draws the tile in this turn.
  pen?.getImageData(0, 0, 1, 1)
  await drawn(pen, k + 1)
}

/**
 * Resolves in the page's next idle stretch, or in a turn of its own where the
 * browser reports none.
 */
const idle = (): Promise<unknown> =>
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
 * The address of the whole raster, clear but for the specks, so that it masks a
 * fill of any ink.
 */
async function raster(): Promise<string> {
  const canvas = Object.assign(document.createElement('canvas'), {
    height: schemas.H * RATIO,
    width: WIDE * RATIO
  })
  await drawn(canvas.getContext('2d', { willReadFrequently: true }), 0)
  return new Promise(done => {
    canvas.toBlob(blob => {
      if (blob) done(URL.createObjectURL(blob))
    })
  })
}

/**
 * An SVG of the noise in the tile whose corner is at `left` and `top`. The
 * filter covers that tile alone, and reads the noise in the drawing's units, so
 * the tiles join into one field.
 */
function tile(left: number, top: number): string {
  const region = `x="${left}" y="${top}" width="${TILE.wide}" height="${TILE.tall}"`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE.wide * RATIO}" height="${TILE.tall * RATIO}" viewBox="${left} ${top} ${TILE.wide} ${TILE.tall}">` +
    `<filter id="g" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" ${region} color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${SEED}" result="noise"/>` +
    '<feColorMatrix in="noise" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.6 0 -0.55" result="alpha"/>' +
    '<feFlood flood-color="white" result="ink"/><feComposite in="ink" in2="alpha" operator="in"/></filter>' +
    `<rect ${region} filter="url(#g)"/></svg>`
  )
}

/**
 * Lays the grain over the drawing's ground, on a layer of its own beneath the
 * drawing, so the drift repaints nothing. The painter it returns sets the drift
 * at `now` seconds into the take, counted from the first word as the video
 * counts it.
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
