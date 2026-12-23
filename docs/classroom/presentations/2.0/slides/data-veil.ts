/**
 * The veil on slide 6's map: the land's own ground laid over the swaths inland,
 * cut clear along the shore and round each gauge.
 */
import type { Box } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import type * as site from '../../stage/site.ts'
import type { Mark } from './data-dots.ts'

/**
 * The veil's lit reach from the shore, from each gauge, and past the box round
 * the Kennebec's, the blur that softens their edges, and how strongly the veil
 * lies on the land beyond, the lengths in stage units.
 */
const VEIL = { band: 44, gauge: 46, gap: 30, soft: 14, strength: 0.88 } as const

/**
 * The shape the veil is lit round: a disc on each gauge, and the Kennebec's as
 * one box, so the shade in its capsule reads whole.
 */
function litOf(marks: readonly Mark[], [x0, y0]: Box): Path2D {
  const lit = new Path2D()
  for (const mark of marks) {
    const [x, y] = [mark.x - x0, mark.y - y0]
    lit.moveTo(x + VEIL.gauge, y)
    lit.arc(x, y, VEIL.gauge, 0, 2 * Math.PI)
  }
  const xs = marks.filter(mark => mark.gap).map(mark => mark.x - x0)
  const ys = marks.filter(mark => mark.gap).map(mark => mark.y - y0)
  lit.roundRect(
    Math.min(...xs) - VEIL.gap,
    Math.min(...ys) - VEIL.gap,
    Math.max(...xs) - Math.min(...xs) + 2 * VEIL.gap,
    Math.max(...ys) - Math.min(...ys) + 2 * VEIL.gap,
    VEIL.gap
  )
  return lit
}

/**
 * The hard-edged shape of what `ink`'s veil is cut by, the band along the
 * `coast` with the `lit` shape, on a canvas of the veil's own size and scale.
 */
function cutsOf(ink: CanvasRenderingContext2D, coast: Path2D, lit: Path2D): HTMLCanvasElement {
  const cuts = ink.canvas.cloneNode() as HTMLCanvasElement
  const pen = cuts.getContext('2d')!
  pen.setTransform(ink.getTransform())
  pen.lineJoin = 'round'
  pen.lineWidth = 2 * VEIL.band
  pen.stroke(coast)
  pen.fill(lit)
  return cuts
}

/**
 * Lays the veil's `color` over the `land`, then takes `cuts` out of it,
 * blurred. The blur is the shadow of `cuts` drawn off the canvas, since
 * Safari's canvas takes no filter.
 */
function lay(ink: CanvasRenderingContext2D, color: string, land: Path2D, cuts: HTMLCanvasElement): void {
  ink.fillStyle = color
  ink.globalAlpha = VEIL.strength
  ink.fill(land, 'evenodd')
  ink.globalAlpha = 1
  ink.globalCompositeOperation = 'destination-out'
  // A shadow takes no transform, and its blur is twice its deviation in the canvas's pixels.
  const scale = ink.getTransform().a
  ink.setTransform(1, 0, 0, 1, 0, 0)
  ink.shadowColor = '#000'
  ink.shadowBlur = 2 * scale * VEIL.soft
  ink.shadowOffsetX = cuts.width
  ink.drawImage(cuts, -cuts.width, 0)
}

/**
 * The rings of a `shore` path, each its points in the order they are drawn.
 */
const ringsIn = (shore: string): [number, number][][] =>
  shore
    .split(/[MZ]/u)
    .filter(Boolean)
    .map(ring => ring.split('L').map(point => point.split(',').map(Number) as [number, number]))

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
 * The line of the `shore`'s rings without the straight edges along their
 * bounding box, which crop the land where its data ends and meet no sea.
 */
export function coastOf(shore: string): string {
  const rings = ringsIn(shore)
  const sides = ([0, 1] as const).flatMap(axis => {
    const [low, high] = rings.reduce(
      (span, ring) => ring.reduce(([a, b], point) => [Math.min(a, point[axis]), Math.max(b, point[axis])], span),
      [Infinity, -Infinity]
    )
    return [
      { axis, at: low },
      { axis, at: high }
    ]
  })
  return rings
    .map(ring => {
      const next = (k: number) => ring[(k + 1) % ring.length]!
      const cropped = ring.map((point, k) => sides.some(({ axis, at }) => point[axis] === at && next(k)[axis] === at))
      const first = cropped.indexOf(true)
      if (first < 0) return `M${ring.join('L')}Z`
      let line = ''
      let open = false
      for (let step = 1; step < ring.length; step++) {
        const k = (first + step) % ring.length
        if (!cropped[k]) line += `${open ? '' : `M${ring[k]!.join()}`}L${next(k).join()}`
        open = !cropped[k]
      }
      return line
    })
    .join('')
}

/**
 * The veil over `panel` on a plate fitted to `box`, drawn once for each scheme
 * as a still, since a blurred mask over the whole coast would be painted again
 * on every frame a swath lands.
 */
export function veilOf(
  sc: Scene,
  ch: site.Plated,
  land: Element,
  marks: readonly Mark[],
  { box, panel }: { box: Box; panel: Box }
): () => void {
  const [x, y, width, height] = panel
  const still = sc.el('image', { height, preserveAspectRatio: 'none', width, x: x - box[0], y: y - box[1] }, ch.world)
  still.setAttribute('clip-path', land.getAttribute('clip-path')!)
  let drawn: boolean | undefined
  return () => {
    // The stage's `color-scheme` follows the root's `dark` class, and reading a class forces no style.
    const dark = document.documentElement.classList.contains('dark')
    if (dark === drawn) return
    const color = getComputedStyle(land).fill
    if (!color) return
    const canvas = document.createElement('canvas')
    canvas.width = 2 * width
    canvas.height = 2 * height
    const ink = canvas.getContext('2d')
    if (!ink) return
    drawn = dark
    ink.setTransform(2, 0, 0, 2, 2 * (box[0] - x), 2 * (box[1] - y))
    const shore = land.getAttribute('d')!
    lay(ink, color, new Path2D(shore), cutsOf(ink, new Path2D(coastOf(shore)), litOf(marks, box)))
    still.setAttribute('href', canvas.toDataURL())
  }
}
