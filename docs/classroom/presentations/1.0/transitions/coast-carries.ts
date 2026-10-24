/**
 * The transition after slide 1, The Coast Carries Over: slide 1's coastline
 * alone carried to where slide 2 draws it, slide 1 fading where it stands,
 * slide 2 filling in outward from the coast, and then slide 2's NOAA marks
 * dropping onto its map one after another.
 */
import * as svg                                        from '../../../../.vitepress/lib/shared/svg.ts'
import { cubicInOut, sineInOut }                       from '../../../../.vitepress/lib/shared/timing.ts'
import { ACTIVE }                                      from '../../stage/gauges.ts'
import { H, W }                                        from '../../stage/schemas.ts'
import { opacityOf, uid }                              from '../../stage/svg.ts'
import * as geometry                                   from '../../transition/geometry.ts'
import * as look                                       from '../../transition/look.ts'
import { type Mask, type Reading, away, maskOf, take } from '../../transition/take.ts'
import type { Moment }                                 from '../../transition/transition.ts'
import { readerMarks, readerOrder }                    from '../slides/survey.ts'

/**
 * One of slide 2's opening marks copied into the veil to drop in along the
 * coast: the copy and its place, the mark it stands for, when it starts to
 * drop, and where it lands.
 */
interface Drop {
  copy  : SVGGElement
  mark  : SVGGElement
  pose  : SVGTransform
  start : number
  x     : number
  y     : number
}

/**
 * The scale `s` and the shift that carry slide 1's gauges onto slide 2's
 * marks for them, beside the matrix slide 1 draws its coast with and the one
 * that hands the carried line over to slide 2's own.
 */
interface Fit {
  handover : DOMMatrix
  m1       : DOMMatrix
  s        : number
  tx       : number
  ty       : number
}

/**
 * What the transition reads of both slides and draws in the veil: both
 * slides' coastlines and the carried line each draws, the fit between them,
 * the band slide 2 fills in from, and the marks that drop in.
 */
interface Parts {
  all   : SVGRectElement
  bands : SVGPathElement[]
  coast : SVGUseElement
  drops : Drop[]
  fit   : Fit
  lines : { line: SVGPathElement, pose: SVGTransform }[]
  mask  : Mask
  pose  : SVGTransform
  there : SVGUseElement
}

/**
 * When the first of slide 2's opening marks starts to drop, how far apart the
 * others follow, and how long each takes to land, as shares of the run.
 */
export const DROP = { apart: 0.05, fall: 0.2, first: 0.58 } as const

/**
 * The drawing of each moment: the carried line moving and turning from blue
 * to sand, slide 2 filling in outward from it, and each mark dropping in.
 */
function carrying({ all, bands, coast, drops, fit, lines, mask, pose, there }: Parts): Moment {
  const { handover, m1, s, tx, ty } = fit
  const [thin, thick]               = [geometry.widthOf(coast), geometry.widthOf(there)]
  const color                       = look.blend(look.colorOf(coast, 'stroke'), look.colorOf(there, 'stroke'))
  // `SVGTransform.setMatrix` takes the browser's own `SVGMatrix`, which `createSVGMatrix` makes.
  const [moved, ahead] = [coast.ownerSVGElement!.createSVGMatrix(), coast.ownerSVGElement!.createSVGMatrix()]
  const scale          = Math.hypot(m1.a, m1.b)
  return (t, incoming, out) => {
    const f  = cubicInOut((t - 0.02) / 0.62)
    const sc = 1 + f * (s - 1)
    moved.a  = sc * m1.a
    moved.b  = sc * m1.b
    moved.c  = sc * m1.c
    moved.d  = sc * m1.d
    moved.e  = sc * m1.e + f * tx
    moved.f  = sc * m1.f + f * ty
    geometry.composed(ahead, moved, handover)
    pose.setMatrix(moved)
    // Slide 2's own coast comes up under the carried one before that one goes, so the line never thins.
    const leave = 1 - cubicInOut((t - 0.78) / 0.17)
    for (const { line, pose: placed } of lines) {
      const carried = placed === lines[0]!.pose
      const lifted  = cubicInOut(t / 0.08) * (1 - sineInOut((f - 0.45) / 0.25))
      placed.setMatrix(carried ? moved : ahead)
      line.style.strokeWidth = `${svg.lerp(thin, thick, f).toFixed(3)}px`
      line.style.stroke      = color(f)
      line.style.opacity     = opacityOf((carried ? lifted : sineInOut((f - 0.3) / 0.25)) * leave)
    }
    const wide = 2700 * cubicInOut((t - 0.18) / 0.62)
    for (const band of bands) {
      const soft             = band === bands[0] ? Math.min(90, wide / 2) : 0
      band.style.strokeWidth = `${((wide + soft) / (sc * scale)).toFixed(2)}px`
    }
    all.style.opacity = opacityOf(cubicInOut((t - 0.6) / 0.26))
    mask.on(incoming)
    // Slide 1's own coast, dimmed toward the frame's edges, gives way to the carried line as it lifts clear.
    away(coast, t >= 0.12, 1 - cubicInOut((t - 0.04) / 0.08))
    away(there, t < 0.64, cubicInOut((t - 0.64) / 0.12))
    out.style.opacity = opacityOf(1 - cubicInOut((t - 0.03) / 0.4))
    dropped(drops, t, ahead)
  }
}

/**
 * A copy in `defs` of the cut `part` keeps, drawn 3 in from every side, since
 * each coastline's ring also runs along its data's box just outside that cut,
 * where a slide's fades hide it and the veil's would not.
 */
function cutOf(part: Element, defs: SVGDefsElement): string | null {
  const cut = referenced(part, 'clip-path')?.cloneNode(true)
  if (!(cut instanceof SVGClipPathElement)) return null
  cut.id = uid('cut')
  for (const rect of cut.querySelectorAll('rect')) {
    for (const length of [rect.x, rect.y]) length.baseVal.value += 3
    for (const length of [rect.width, rect.height]) length.baseVal.value -= 6
  }
  defs.append(cut)
  return `url(#${cut.id})`
}

/**
 * Brings each of `drops` down onto the map `t` of the way through the run,
 * from above the frame's plane, growing smaller and surer as it lands, each
 * placed through `matrix`, which it writes over.
 */
function dropped(drops: readonly Drop[], t: number, matrix: DOMMatrix): void {
  for (const drop of drops) {
    const u  = svg.clamp((t - drop.start) / DROP.fall)
    const k  = svg.lerp(2.2, 1, cubicInOut(u))
    matrix.a = matrix.d = k
    matrix.b = matrix.c = 0
    matrix.e = drop.x - k * drop.x
    matrix.f = drop.y - 46 * (1 - cubicInOut(u)) - k * drop.y
    drop.pose.setMatrix(matrix)
    drop.copy.style.opacity = opacityOf(sineInOut(u / 0.55))
    away(drop.mark)
  }
}

/**
 * Each of the first network's marks, the ones slide 2 opens on, copied into
 * the veil to drop in along the coast once it has landed.
 */
const dropping = ({ from, layer, to }: Reading): Drop[] =>
  [...to.querySelectorAll<SVGGElement>('.tk-fly.tk-noaa')].map((mark, k) => {
    const [x, y] = geometry.centerOf(mark, to)
    const copy   = look.copyOf(mark, to, svg.node('g', {}, layer)).parentNode as SVGGElement
    const pose   = copy.transform.baseVal.appendItem(from.createSVGTransform())
    return { copy, mark, pose, start: DROP.first + DROP.apart * k, x, y }
  })

/**
 * The band slide 2 fills in from, inside `mask`, over slide 2's map alone, so
 * its words come in by a fade rather than past an edge: the shore east of
 * slide 1's cut, so it can widen past it, a wider band at half strength under
 * the band itself softening its edge.
 */
function filling(
  { defs, from, to } : Reading,
  mask               : Mask,
  coast              : SVGUseElement,
  there              : SVGUseElement
): { bands: SVGPathElement[], pose: SVGTransform } {
  const id   = uid('map')
  const clip = svg.node('clipPath', { clipPathUnits: 'userSpaceOnUse', id }, defs)
  svg.node('rect', { height: H + 20, width: W, x: geometry.matrixOf(there, to).e, y: -10 }, clip)
  const reach = svg.node('g', {}, svg.node('g', { 'clip-path': `url(#${id})` }, mask.g))
  const west  = Number(referenced(coast, 'clip-path')?.querySelector('rect')?.getAttribute('x') ?? -1e9)
  const runs  = geometry.thinned(referenced(coast, 'href')!.getAttribute('d')!, 14)
    .flatMap(run => run.reduce<svg.Point[][]>((split, point) => {
      if (point[0] < west) split.push([])
      else split.at(-1)!.push(point)
      return split
    }, [[]]))
    .filter(run => run.length > 1)
  const bands = [0.5, 1].map(strength => svg.node('path', {
    'd'               : runs.map(run => svg.trail(run)).join(''),
    'fill'            : 'none',
    'stroke'          : '#fff',
    'stroke-linecap'  : 'round',
    'stroke-linejoin' : 'round',
    'stroke-opacity'  : strength
  }, reach))
  return { bands, pose: reach.transform.baseVal.appendItem(from.createSVGTransform()) }
}

/**
 * The fit that carries slide 1's gauges onto slide 2's marks for them, matrix
 * for matrix, since each slide draws its own simplification of the coast.
 */
function fitted({ from, outgoing, to }: Reading, coast: SVGUseElement, there: SVGUseElement): Fit {
  const m1    = geometry.matrixOf(coast, from)
  const spots = new Map([...from.querySelectorAll('.gauge')].map((mark, index) => {
    const box = geometry.boxOf(mark, outgoing)
    return [ACTIVE[index], [box.cx, box.cy] as svg.Point]
  }))
  const marks = readerMarks(to)
  const pairs = readerOrder()
    .map((gauge, index) => [spots.get(gauge), marks[index] && geometry.centerOf(marks[index], to)] as const)
    .filter((pair): pair is readonly [svg.Point, svg.Point] => Boolean(pair[0] && pair[1]))
  const { s, tx, ty } = geometry.similarity(pairs)
  const landed        = new DOMMatrix([s * m1.a, s * m1.b, s * m1.c, s * m1.d, s * m1.e + tx, s * m1.f + ty])
  return { handover: landed.inverse().multiply(geometry.matrixOf(there, to)), m1, s, tx, ty }
}

/**
 * Reads both slides and draws the veil's parts: the carried line, slide 1's
 * until it is under way and slide 2's from then on, the two moving as one.
 */
function parted(reading: Reading): Parts {
  const { defs, from, layer, to } = reading
  const coast                     = from.querySelector<SVGUseElement>('use.tr-coast')!
  const there                     = to.querySelector<SVGUseElement>('use.tr-coast')!
  const lines                     = [coast, there].map(part => {
    const holder = svg.node('g', {}, layer)
    const line   = svg.node('path', {
      'clip-path'       : cutOf(part, defs),
      'd'               : referenced(part, 'href')!.getAttribute('d'),
      'fill'            : 'none',
      'stroke-linejoin' : 'round',
      'vector-effect'   : 'non-scaling-stroke'
    }, holder)
    return { line, pose: holder.transform.baseVal.appendItem(from.createSVGTransform()) }
  })
  const mask            = maskOf(defs)
  const { bands, pose } = filling(reading, mask, coast, there)
  const all             = mask.whole()
  const drops           = dropping(reading)
  return { all, bands, coast, drops, fit: fitted(reading, coast, there), lines, mask, pose, there }
}

/**
 * The element `part`'s `attribute` names, by the id in its `url(#...)` or its
 * `#...`.
 */
const referenced = (part: Element, attribute: string): Element | null =>
  document.querySelector(`#${CSS.escape(part.getAttribute(attribute)?.match(/#([^)"']+)/u)?.[1] ?? '')}`)

export const COAST_CARRIES = take({
  build    : reading => carrying(parted(reading)),
  cue      : 'coastTapeC',
  cueAt    : 0,
  duration : 2300,
  name     : 'The Coast Carries Over'
})
