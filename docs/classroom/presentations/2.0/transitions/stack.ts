/**
 * The shaded areas of slide 11's three pictures gather into Port Clyde's bar
 * on slide 12, while each line of the heading rolls over in its place.
 */
import { type Point, clamp, cubicInOut, lerp, node } from '@tidemark/kit/drawing'

import { opacityOf, uid } from '../../stage/svg.ts'
import { matrixOf } from '../../transition/geometry.ts'
import { away, type Reading } from '../../transition/take.ts'
import type { Moment } from '../../transition/transition.ts'
import { fx, put } from '../slides/motion.ts'
import { BASE, BIG } from '../slides/next-data.ts'
import { ROWS } from '../slides/tried-data.ts'
import * as frame from './frame.ts'

// The milliseconds into the change by which slide 12 starts to show, past which the veil is needed.
const BARE = 40
const COUNT = ROWS.reduce((sum, row) => sum + row.n, 0)
const FLIGHTS = [
  [439, 842],
  [609, 1087],
  [859, 1342]
] as const
const LABEL = [1409, 1612] as const
// Milliseconds before the change's two held frames end at which its drawing starts.
const LEAD = 10
const TITLE = [1570, 1858] as const
const SAMPLES = 71
const LOOK = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'paint-order',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variation-settings',
  'letter-spacing',
  'text-anchor',
  'text-transform'
] as const

/**
 * Copies a line of a slide onto the veil, in the look its slide gives it.
 */
function ghost(part: SVGGraphicsElement, svg: SVGSVGElement, parent: Element): void {
  const at = matrixOf(part.parentNode as SVGGraphicsElement, svg)
  const copy = part.cloneNode(true) as SVGGraphicsElement
  const drawn = [part, ...part.querySelectorAll<SVGElement>('*')]
  for (const [i, el] of [copy, ...copy.querySelectorAll<SVGElement>('*')].entries()) {
    const look = getComputedStyle(drawn[i]!)
    for (const key of LOOK) el.style.setProperty(key, look.getPropertyValue(key))
    el.removeAttribute('id')
  }
  node('g', { transform: at.toString() }, parent).append(copy)
}

/**
 * The kicker, title and number of both slides. Each old line rolls up out of
 * a window it shares with the new one, kept clear of the other lines.
 */
function headings({ defs, from, incoming, layer, outgoing, to }: Reading): (ms: number) => void {
  const sides = [from, to].map(svg => {
    const title = svg.querySelector<SVGTextElement>('.tk-title')!
    const number = svg.querySelector<SVGTextElement>(':scope > text.tk-label.tk-end')!
    return [title.previousElementSibling as SVGTextElement, title, number] as const
  })
  const boxes = sides.map((lines, side) => lines.map(line => frame.bounds(line, side ? incoming : outgoing)))
  const rolls = sides[0]!.map((old, i) => {
    const next = sides[1]![i]!
    const a = boxes[0]![i]!
    const b = boxes[1]![i]!
    const foot = Math.max(a.y + a.h, b.y + b.h)
    let top = Math.min(a.y, b.y) - 7
    let bottom = foot + 7
    for (const other of boxes.flat()) {
      const beside = other.x >= Math.max(a.x + a.w, b.x + b.w) || other.x + other.w <= Math.min(a.x, b.x)
      if (other === a || other === b || beside) continue
      if (other.cy < a.y) top = Math.max(top, other.y + other.h)
      /* The title's em box reaches up into the kicker's, well above its letters. */
      else if (other.cy > a.y + a.h) bottom = Math.min(bottom, Math.max(other.y, foot))
    }
    const id = uid('roll')
    const height = bottom - top
    const clip = node('clipPath', { clipPathUnits: 'userSpaceOnUse', id }, defs)
    node('rect', { height: fx(height), width: 9600, x: -4000, y: fx(top) }, clip)
    const seen = node('g', {}, layer)
    const leaving = node('g', {}, seen)
    const coming = node('g', {}, seen)
    ghost(old, from, leaving)
    ghost(next, to, coming)
    const [start, stop] = i === 1 ? TITLE : LABEL
    return (ms: number): void => {
      const p = frame.move(ms, start, stop)
      /* At either end one line stands whole in the window and the other lies outside it. */
      if (p > 0 && p < 1) seen.setAttribute('clip-path', `url(#${id})`)
      else seen.removeAttribute('clip-path')
      away(leaving, p >= 1)
      away(coming, p <= 0)
      put(leaving, 'transform', `translate(0 ${fx(-p * height)})`)
      put(coming, 'transform', `translate(0 ${fx((1 - p) * height)})`)
      away(old)
      away(next)
    }
  })
  return ms => {
    for (const roll of rolls) roll(ms)
  }
}

/**
 * Points evenly spaced along a path, carried into the stage's units.
 */
function outline(path: SVGPathElement, at?: DOMMatrix): Point[] {
  const length = path.getTotalLength()
  return Array.from({ length: SAMPLES }, (_, k) => {
    const on = path.getPointAtLength((length * k) / SAMPLES)
    const { x, y } = at ? at.transformPoint(on) : on
    return [x, y]
  })
}

/**
 * The run of `target`, either way round and from any start, whose points lie
 * nearest their partners in `source`, so the area morphs without twisting.
 */
function aligned(source: Point[], target: Point[]): Point[] {
  let best = target
  let least = Number.POSITIVE_INFINITY
  for (const run of [target, target.toReversed()]) {
    for (let start = 0; start < run.length; start++) {
      const turned = [...run.slice(start), ...run.slice(0, start)]
      const cost = turned.reduce((sum, [x, y], k) => sum + (x - source[k]![0]) ** 2 + (y - source[k]![1]) ** 2, 0)
      if (cost < least) {
        best = turned
        least = cost
      }
    }
  }
  return best
}

/**
 * Each picture's shaded area flies to the foot of the bar as a block as tall
 * as its share of the tests, its own color running into the bar's shading.
 */
function blocks({ defs, from, layer, to }: Reading): (ms: number) => void {
  const areas = [...from.querySelectorAll(':scope > g[transform*="scale("]')].flatMap(
    side => [...side.querySelectorAll('path')].find(path => getComputedStyle(path).fill !== 'none') ?? []
  )
  const id = shading(defs, to)
  let foot = BASE
  const paints = ROWS.map(({ n }, i) => {
    const base = foot
    foot -= (BIG.h * n) / COUNT
    const landed = landing(base, i === ROWS.length - 1, foot)
    return flight(areas[i]!, defs, from, id, landed, layer, FLIGHTS[i]!)
  })
  /* Slide 12 stands its bar from its first frame, which the flying blocks are still to make. */
  const bar = to.querySelector<SVGElement>('path[fill*="mixed"]')!.parentElement!
  return ms => {
    for (const paint of paints) paint(ms)
    away(bar)
  }
}

/**
 * One area on the veil, leaving its picture at `go` and landing as its block
 * of the bar, its own color giving way to the bar's shading.
 */
function flight(
  area: SVGPathElement,
  defs: Element,
  from: SVGSVGElement,
  id: string,
  landed: string,
  layer: Element,
  [go, land]: readonly [number, number]
): (ms: number) => void {
  const at = matrixOf(area, from)
  const source = outline(area, at)
  const target = aligned(source, outline(node('path', { d: landed })))
  const look = getComputedStyle(area)
  const own = node('path', { fill: look.fill }, layer)
  const shade = node('path', { fill: `url(#${id})` }, layer)
  const start = area.getAttribute('d')!
  const placed = at.toString()
  const opacity = Number(look.fillOpacity || 1)
  let drawn: number | undefined
  return ms => {
    /* Eased on a clock run as its 2.5th power, to leave gently and land on its note. */
    const u = cubicInOut(clamp((ms - go) / (land - go)) ** 2.5)
    away(area)
    /* A block that stands still is left as it was last drawn. */
    if (u === drawn) return
    drawn = u
    const still = u <= 0
    const d = still ? start : u >= 1 ? landed : between(source, target, u)
    for (const part of [own, shade]) {
      part.setAttribute('d', d)
      part.setAttribute('transform', still ? placed : '')
    }
    own.setAttribute('fill-opacity', String(opacity * (1 - u)))
    shade.setAttribute('fill-opacity', String(u))
  }
}

/**
 * The outline a share `u` of the way from `source` to `target`, as path data.
 */
function between(source: Point[], target: Point[], u: number): string {
  const toward = ([x, y]: Point, k: number): string =>
    `${fx(lerp(x, target[k]![0], u))} ${fx(lerp(y, target[k]![1], u))}`
  return `M${source.map(toward).join('L')}Z`
}

/**
 * The outline of one block of the bar between its `base` and `top`, rounded
 * at the shoulders where it is the topmost.
 */
function landing(base: number, last: boolean, top: number): string {
  const [left, right] = [BIG.x, BIG.x + BIG.w]
  return last
    ? `M${left} ${base}V${top + 6}Q${left} ${top} ${left + 6} ${top}H${right - 6}` +
        `Q${right} ${top} ${right} ${top + 6}V${base}Z`
    : `M${left} ${base}V${top - 1}H${right}V${base}Z`
}

/**
 * Copies the gradient of slide 12's bar onto the veil, in stage units, and
 * hands back its id.
 */
function shading(defs: Element, to: SVGSVGElement): string {
  const id = uid('shade')
  const gradient = node(
    'linearGradient',
    { gradientUnits: 'userSpaceOnUse', id, x1: 0, x2: 0, y1: BASE, y2: BASE - BIG.h },
    defs
  )
  /* A stop names a color the slide's sheet declares, which the veil lies outside. */
  for (const stop of to.querySelectorAll('linearGradient[id*="mixed"] stop')) {
    node('stop', { offset: stop.getAttribute('offset')!, 'stop-color': getComputedStyle(stop).stopColor }, gradient)
  }
  return id
}

/**
 * Draws the heading and the areas on the veil, over the marks they copy.
 */
function gathered(parts: Reading): (at: number) => void {
  /* A node added to the page between two style reads makes it resolve every style again. */
  const [defs, layer] = [node('defs'), node('g')]
  const roll = headings({ ...parts, defs, layer })
  const gather = blocks({ ...parts, defs, layer })
  parts.defs.append(...defs.children)
  parts.layer.append(...layer.children)
  return at => {
    roll(at)
    gather(at)
  }
}

/**
 * Slide 11 goes but for its heading and the three areas, which carry on as the
 * heading and the bar of slide 12.
 */
export function stack(parts: Reading): Moment {
  let veil: ((at: number) => void) | undefined
  let begun = false
  return (ms, next) => {
    const at = ms + LEAD
    /* Slide 12 lies over slide 11, so its page fading in is what takes slide 11 out. */
    next.style.opacity = opacityOf(frame.move(at, 0, 380))
    /*
     * The first frame already holds slide 12's build, and slide 11 stands
     * alone in it, so the veil is built at the next.
     */
    if (begun || at >= BARE) (veil ??= gathered(parts))(at)
    begun = true
  }
}
