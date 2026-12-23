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
 * The strips the raster is drawn in, each on a load of its own so a frame can
 * paint between two.
 */
const STRIPS = 9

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
 * An SVG of the noise from `top`, `tall` units down, its filter spanning the
 * whole raster so every strip reads one field.
 */
function strip(tall: number, top: number): string {
  const whole = `width="${WIDE}" height="${schemas.H}"`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE * RATIO}" height="${tall * RATIO}" viewBox="0 ${top} ${WIDE} ${tall}">` +
    `<filter id="g" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x="0" y="0" ${whole} color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${SEED}" stitchTiles="stitch" result="noise"/>` +
    '<feColorMatrix in="noise" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.6 0 -0.55" result="alpha"/>' +
    '<feFlood flood-color="white" result="ink"/><feComposite in="ink" in2="alpha" operator="in"/></filter>' +
    `<rect ${whole} filter="url(#g)"/></svg>`
  )
}

/**
 * Draws the strips from the `k`th down onto `canvas`, each once the one above
 * it is down.
 */
async function drawn(canvas: HTMLCanvasElement, k: number): Promise<void> {
  if (k === STRIPS) return
  const tall = schemas.H / STRIPS
  const image = new Image()
  await new Promise(done => {
    image.addEventListener('load', done, { once: true })
    image.src = `data:image/svg+xml,${encodeURIComponent(strip(tall, k * tall))}`
  })
  canvas.getContext('2d')?.drawImage(image, 0, k * tall * RATIO)
  await drawn(canvas, k + 1)
}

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
  await drawn(canvas, 0)
  return new Promise(done => {
    canvas.toBlob(blob => {
      if (blob) done(URL.createObjectURL(blob))
    })
  })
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
  void masked((still.address ??= raster()), specks, wash)
  return now => {
    const drifted = (DRIFT * Math.max(0, now - SAID.each)) % WRAP
    specks.style.transform = `translateX(${((100 * drifted) / WIDE).toFixed(3)}%)`
  }
}
