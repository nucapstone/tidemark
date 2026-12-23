/**
 * The picture of the veil on slide 6's map: the land's own ground laid over the
 * swaths inland, cut clear along the shore and round each gauge. A page and a
 * worker both draw it, so nothing here reads the document.
 */
import type { Box } from '@tidemark/kit/drawing'

import type { Mark } from './data-dots.ts'

type Ink = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/**
 * A canvas of the page's or of a worker's.
 */
interface Sheet {
  height: number
  width: number
  getContext(id: '2d'): Ink | null
}

/**
 * What the veil's picture is drawn from: the plate's `box`, the `panel` it
 * covers, the land's `shore` path in the box's units, the gauges it is cut
 * round, and the ground's `color`.
 */
export interface Veil {
  box: Box
  color: string
  marks: readonly Pick<Mark, 'gap' | 'x' | 'y'>[]
  panel: Box
  shore: string
}

/**
 * A veil posted to the worker, with the canvas to draw it on.
 */
export interface Drawn {
  canvas: OffscreenCanvas
  veil: Veil
}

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
function litOf(marks: Veil['marks'], [x0, y0]: Box): Path2D {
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
 * Draws on `cuts` the hard-edged shape of what `ink`'s veil is cut by, the band
 * along the `coast` with the `lit` shape, at the veil's own scale.
 */
function cutsOf(coast: Path2D, cuts: Sheet, ink: Ink, lit: Path2D): Sheet {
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
function lay(ink: Ink, color: string, land: Path2D, cuts: Sheet): void {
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
  ink.drawImage(cuts as CanvasImageSource, -cuts.width, 0)
}

/**
 * Draws the `veil` on a canvas `made` at twice its panel's size, or returns
 * nothing where the canvas gives no context.
 */
export function inked<Made extends Sheet>(made: (width: number, height: number) => Made, veil: Veil): Made | undefined {
  const { box, color, marks, panel, shore } = veil
  const [x, y, width, height] = panel
  const canvas = made(2 * width, 2 * height)
  const ink = canvas.getContext('2d')
  if (!ink) return undefined
  ink.setTransform(2, 0, 0, 2, 2 * (box[0] - x), 2 * (box[1] - y))
  const cuts = cutsOf(new Path2D(coastOf(shore)), made(2 * width, 2 * height), ink, litOf(marks, box))
  lay(ink, color, new Path2D(shore), cuts)
  return canvas
}

/**
 * The rings of a `shore` path, each its points in the order they are drawn.
 */
export const ringsIn = (shore: string): [number, number][][] =>
  shore
    .split(/[MZ]/u)
    .filter(Boolean)
    .map(ring => ring.split('L').map(point => point.split(',').map(Number) as [number, number]))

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
