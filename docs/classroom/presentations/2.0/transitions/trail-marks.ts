/**
 * What the take from slide 6 to slide 7 draws beside the camera: the headings'
 * handover, the circle slide 7 opens through, a ring at each note, and the
 * grain and sheet beside the two layers.
 */
import { type Point, clamp, distance, lerp, node } from '@tidemark/kit/drawing'
import { least } from 'd3-array'

import * as schemas from '../../stage/schemas.ts'
import * as svg from '../../stage/svg.ts'
import { copyOf } from '../../transition/look.ts'
import { away, lay, type Reading } from '../../transition/take.ts'
import { rest } from '../slides/motion.ts'
import { TAKE_SEED, washAt } from '../slides/residual-grain.ts'
import * as frame from './frame.ts'
import * as trailCamera from './trail-camera.ts'

/**
 * A gauge of slide 6: where its dot stands, how wide it is, and its fill.
 */
export interface Site {
  color: string
  cx: number
  cy: number
  w: number
}

/**
 * The milliseconds at which the cue's low note rings a gauge.
 */
const MALLET = 1626
/**
 * The milliseconds at which each step of the cue's tone rings a gauge.
 */
const STEPS = [136, 406, 646, 882, 1126] as const

/**
 * The eased share of a move, held to none and all.
 */
export const smooth = (share: number): number => rest(clamp(share))

/**
 * Each slide's heading and folio at `ms`: slide 6's hand over to their copies
 * as the camera leaves, and slide 7's copies come up, then hand back to the
 * slide once the camera rests.
 */
export function headings({ from, layer, to }: Reading): (ms: number) => void {
  // An append between two copies' style reads restyles the whole page, so the copies join `layer` together.
  const held = node('g')
  const [left, ahead] = [from, to].map(drawing =>
    [
      drawing.querySelector('.tk-title')!.parentNode as SVGGElement,
      [...drawing.querySelectorAll<SVGTextElement>('text.tk-end.tk-halo')].at(-1)
    ].flatMap(part => (part ? [{ copy: copyOf(part, drawing, held), part }] : []))
  )
  layer.append(...held.children)
  return ms => {
    for (const [parts, own, copied] of [
      [left!, 1 - smooth((ms - 100) / 100), smooth(ms / 100) * (1 - smooth((ms - 500) / 500))],
      [ahead!, smooth((ms - 1960) / 100), smooth((ms - 1000) / 600) * (1 - smooth((ms - 2060) / 130))]
    ] as const) {
      for (const { copy, part } of parts) {
        away(part, own <= 0, own)
        copy.style.opacity = svg.opacityOf(copied)
      }
    }
  }
}

/**
 * Masks slide 7's `layer` to its opening: a circle about `center`, `opened` of
 * the way past the frame's farthest corner and soft over its last 240 units,
 * and the edges of the slide's own rectangle, feathered while it is the smaller
 * of the two. The layer is drawn from `corner` at `size` of the frame and the
 * mask lies in the layer's own coordinates, so each length of the frame is
 * divided by `size`. The camera ends `full` times as close as it starts.
 */
export function open(
  layer: HTMLElement,
  center: Point,
  corner: Point,
  full: number,
  opened: number,
  size: number
): void {
  const images: string[] = []
  const feather = 300 * clamp((1 - size) / (1 - 1 / full))
  const far = Math.hypot(Math.max(center[0], schemas.W - center[0]), Math.max(center[1], schemas.H - center[1]))
  const reach = opened < 1 ? lerp(0, far + 240, opened) : 0
  if (reach > 0) {
    const solid = ((Math.max(0, reach - 240) / reach) * 100).toFixed(3)
    const [x, y] = [(center[0] - corner[0]) / size, (center[1] - corner[1]) / size]
    images.push(
      `radial-gradient(ellipse ${svg.across(reach / size)} ${svg.down(reach / size)} at ` +
        `${svg.across(x)} ${svg.down(y)}, #000 ${solid}%, transparent 100%)`
    )
  }
  if (feather > 0.5) {
    const edge = feather / size
    for (const [side, length, share] of [
      ['right', schemas.W, svg.across],
      ['bottom', schemas.H, svg.down]
    ] as const) {
      images.push(
        `linear-gradient(to ${side}, transparent, #000 ${share(edge)}, #000 ${share(length - edge)}, transparent)`
      )
    }
  }
  layer.style.maskImage = images.join(', ')
  layer.style.maskComposite = images.map(() => 'intersect').join(', ')
}

/**
 * The rings on `layer`, one gauge of `sites` to a note: each step of the tone
 * rings the gauge nearest the coast point the camera follows, and the low note
 * the gauge nearest the frame's center. The painter it returns draws each ring
 * `ms` into the take, where `screen` puts its gauge at the camera's `zoom`.
 */
export function rings(
  layer: SVGGElement,
  path: trailCamera.Camera,
  sites: readonly Site[]
): (ms: number, screen: (x: number, y: number) => Point, zoom: number) => void {
  const left = new Set(sites)
  const nearest = (point: Point): Site => {
    const site = least(left, ({ cx, cy }) => distance([cx, cy], point))!
    left.delete(site)
    return site
  }
  const notes = [
    ...STEPS.map(at => ({ at, fall: 260, grow: 9, site: nearest(path.follow(trailCamera.way(at))), top: 0.9 })),
    { at: MALLET, fall: 380, grow: 22, site: nearest(path.view(trailCamera.way(MALLET))), top: 1 }
  ]
  const marked = notes.map(note =>
    Object.assign(note, {
      mark: node(
        'circle',
        { fill: 'none', stroke: note.site.color, 'stroke-width': 3, 'vector-effect': 'non-scaling-stroke' },
        layer
      )
    })
  )
  return (ms, screen, zoom) => {
    for (const { at, fall, grow, mark, site, top } of marked) {
      const [x, y] = screen(site.cx, site.cy)
      const shown = ms < at ? smooth((ms - at + 40) / 40) : 1 - smooth((ms - at) / fall)
      frame.dot(mark, x, y, (zoom * site.w) / 2 + (grow * zoom) / path.zoomAt(trailCamera.way(at)))
      mark.style.opacity = svg.opacityOf(top * shown)
    }
  }
}

/**
 * The grain over both slides and the page-colored sheet that fades slide 6, as
 * the talk's video draws them through the take. The painter it returns lays
 * both beside `last`, with `left` of slide 6 showing through the sheet.
 */
export function washes(): (left: number, last: HTMLElement) => void {
  const [sheet, grain] = [
    'background:var(--tm-page)',
    'z-index:3;opacity:0.05;pointer-events:none;will-change:transform'
  ].map(look => {
    const wash = document.createElement('div')
    wash.style.cssText = `position:absolute;inset:0;${look}`
    return wash
  }) as [HTMLDivElement, HTMLDivElement]
  return (left, last) => {
    if (!sheet.isConnected) {
      sheet.style.zIndex = last.style.zIndex
      lay(last, sheet, grain)
      speckle(grain, washAt(last))
    }
    last.style.opacity = left > 0.002 ? '' : '0'
    sheet.style.opacity = left < 0.998 ? svg.opacityOf(1 - left) : '0'
  }
}

/**
 * The grain as a filter over the whole stage, which `wash` draws as it first
 * paints.
 */
function filtered(wash: HTMLElement): void {
  const id = svg.uid('grain')
  const field = node(
    'svg',
    {
      height: '100%',
      preserveAspectRatio: 'none',
      viewBox: `0 0 ${schemas.W} ${schemas.H}`,
      width: '100%'
    },
    wash
  )
  const filter = node(
    'filter',
    {
      'color-interpolation-filters': 'sRGB',
      height: '100%',
      id: id,
      width: '100%',
      x: 0,
      y: 0
    },
    field
  )
  node('feTurbulence', { baseFrequency: 0.85, numOctaves: 2, seed: TAKE_SEED, type: 'fractalNoise' }, filter)
  const speck = '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.6 0 -0.55'
  node('feColorMatrix', { result: 'speck', type: 'matrix', values: speck }, filter)
  node('feFlood', { result: 'ink', style: 'flood-color:var(--tm-ink)' }, filter)
  node('feComposite', { in: 'ink', in2: 'speck', operator: 'in' }, filter)
  node('rect', { filter: `url(#${id})`, height: schemas.H, width: schemas.W }, field)
}

/**
 * Fills `wash` with the take's specks in the page's ink, from the raster `made`
 * ahead, or else through the filter.
 */
function speckle(wash: HTMLElement, made: HTMLCanvasElement | undefined): void {
  if (!made) return filtered(wash)
  const canvas = Object.assign(document.createElement('canvas'), { height: made.height, width: made.width })
  canvas.style.cssText = 'display:block;width:100%;height:100%;color:var(--tm-ink)'
  wash.append(canvas)
  const pen = canvas.getContext('2d')!
  pen.drawImage(made, 0, 0)
  pen.globalCompositeOperation = 'source-in'
  pen.fillStyle = getComputedStyle(canvas).color
  pen.fillRect(0, 0, canvas.width, canvas.height)
}
