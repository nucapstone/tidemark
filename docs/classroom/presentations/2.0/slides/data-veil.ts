/**
 * The veil on slide 6's map: the land's own ground laid over the swaths inland,
 * cut clear along the shore and round each gauge.
 */
import type { Box } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import type * as site from '../../stage/site.ts'
import type { Mark } from './data-map.ts'

/**
 * The veil's lit band along the shore and round each gauge, the softness of
 * their edges, and how strongly the veil lies on the land beyond, in stage
 * units.
 */
const VEIL = { band: 44, gauge: 46, soft: 14, strength: 0.88 } as const

/**
 * The share of the veil left `past` stage units beyond a cut's edge, close to a
 * normal distribution's share under it.
 */
const left = (past: number): number => 0.5 + 0.5 * Math.tanh((1.2 * past) / VEIL.soft)

/**
 * Cuts `path`, grown by `edge`, out of what `ink` holds, its rim softened by
 * strokes each narrower than the last.
 */
function cut(ink: CanvasRenderingContext2D, edge: number, path: Path2D): void {
  const step = 6
  for (let past = 24; past >= -24; past -= step) {
    ink.globalAlpha = 1 - left(past - step / 2) / left(past + step / 2)
    ink.lineWidth = 2 * (edge + past)
    ink.stroke(path)
  }
  ink.globalAlpha = 1
}

/**
 * The paths the veil is cut round: a disc on each gauge, and the Kennebec's as
 * one box, so the shade in its capsule reads whole.
 */
function litOf(marks: readonly Mark[], [x0, y0]: Box): readonly Path2D[] {
  const discs = new Path2D()
  for (const mark of marks) {
    const [x, y] = [mark.x - x0, mark.y - y0]
    discs.moveTo(x + VEIL.gauge - 24, y)
    discs.arc(x, y, VEIL.gauge - 24, 0, 2 * Math.PI)
  }
  const xs = marks.filter(mark => mark.gap).map(mark => mark.x - x0)
  const ys = marks.filter(mark => mark.gap).map(mark => mark.y - y0)
  const gap = new Path2D()
  gap.roundRect(
    Math.min(...xs) - 30,
    Math.min(...ys) - 30,
    Math.max(...xs) - Math.min(...xs) + 60,
    Math.max(...ys) - Math.min(...ys) + 60,
    30
  )
  return [discs, gap]
}

/**
 * Lays the veil's `color` over the `land`, then cuts the band along its `coast`
 * and each of the `lit` paths out of it.
 */
function lay(
  ink   : CanvasRenderingContext2D,
  color : string,
  land  : Path2D,
  coast : Path2D,
  lit   : readonly Path2D[]
): void {
  ink.fillStyle = color
  ink.globalAlpha = VEIL.strength
  ink.fill(land, 'evenodd')
  ink.globalCompositeOperation = 'destination-out'
  ink.fillStyle = ink.strokeStyle = '#000'
  ink.lineJoin = 'round'
  cut(ink, VEIL.band, coast)
  for (const path of lit) {
    ink.fill(path)
    cut(ink, 24, path)
  }
}

/**
 * The rings of a `shore` path, each its points in the order they are drawn.
 */
const ringsIn = (shore: string): [number, number][][] =>
  shore
    .split(/[MZ]/)
    .filter(Boolean)
    .map(ring => ring.split('L').map(point => point.split(',').map(Number) as [number, number]))

/**
 * The `shore` with the points on its western edge, where the land's data ends,
 * carried out to `west`.
 */
export function carriedWest(shore: string, west: number): string {
  const rings = ringsIn(shore)
  const edge = rings.reduce((low, ring) => ring.reduce((a, [x]) => Math.min(a, x), low), Infinity)
  return rings
    .map(ring => `M${ring.map(([x, y]) => `${x === edge ? west : x},${y}`).join('L')}Z`)
    .join('')
}

/**
 * The line of the `shore`'s rings without the straight edges along their
 * bounding box, which crop the land where its data ends and meet no sea.
 */
export function coastOf(shore: string): string {
  const rings = ringsIn(shore)
  const sides = ([0, 1] as const).flatMap(axis => {
    const [low, high] = rings.reduce(
      (span, ring) =>
        ring.reduce(([a, b], point) => [Math.min(a, point[axis]), Math.max(b, point[axis])], span),
      [Infinity, -Infinity]
    )
    return [{ axis, at: low }, { axis, at: high }]
  })
  return rings
    .map(ring => {
      const next = (k: number) => ring[(k + 1) % ring.length]!
      const cropped = ring.map((point, k) =>
        sides.some(({ axis, at }) => point[axis] === at && next(k)[axis] === at)
      )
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
  let drawn = ''
  return () => {
    const color = getComputedStyle(land).fill
    if (!color || color === drawn) return
    const canvas = document.createElement('canvas')
    canvas.width = 2 * width
    canvas.height = 2 * height
    const ink = canvas.getContext('2d')
    if (!ink) return
    drawn = color
    ink.setTransform(2, 0, 0, 2, 2 * (box[0] - x), 2 * (box[1] - y))
    const shore = land.getAttribute('d')!
    lay(ink, color, new Path2D(shore), new Path2D(coastOf(shore)), litOf(marks, box))
    still.setAttribute('href', canvas.toDataURL())
  }
}
