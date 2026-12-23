/**
 * The camera tracks the coast from slide 6 to Bar Harbor, where slide 7 opens.
 */
import { type Point, clamp, lerp, node } from '@tidemark/kit/drawing'

import { ACTIVE } from '../../stage/gauges.ts'
import * as svg from '../../stage/svg.ts'
import { copyOf } from '../../transition/look.ts'
import { away, type Reading } from '../../transition/take.ts'
import { fx, rest } from '../slides/motion.ts'
import { LENS } from '../slides/residual-lens.ts'
import * as frame from './frame.ts'

/**
 * How long the take runs, after which slide 7 stands on its own ground.
 */
const END = 2200
/**
 * Where the camera over slide 6 looks, in the slide's units, at each share of
 * its way to Bar Harbor, where it ends.
 */
const LOOKS = [
  [0, 488, 456],
  [0.392, 573, 496],
  [0.695, 756, 489]
] as const
const STEPS = [136, 406, 646, 882, 1126, 1626]

/**
 * The point the camera looks at `u` of its way through `LOOKS` to `end`.
 */
function look(end: Point, u: number): Point {
  const looks = [...LOOKS, [1, ...end] as const]
  const i = Math.max(
    1,
    looks.findIndex(([at]) => at >= u)
  )
  const [from, x0, y0] = looks[i - 1]!
  const [to, x1, y1] = looks[i]!
  const f = (u - from) / (to - from)
  return [lerp(x0, x1, f), lerp(y0, y1, f)]
}

/**
 * The slide draws gauges in catalog order. Rings mark them west to east as the
 * camera closes on the Bar Harbor anchor in the middle of the lens, while the
 * slide's head stays where it stands and fades. Slide 7 lies over slide 6 with
 * its ground clear, its map following the same camera down to its own place.
 */
export function trail({ from, layer, outgoing }: Reading): frame.Moment {
  const dots = [...from.querySelectorAll('.tk-dt-dot')].slice(0, ACTIVE.length)
  const bay = ACTIVE.findIndex(gauge => gauge.station === 'NWLON_8413320')
  const sites = dots
    .map((el, i) => Object.assign(frame.bounds(el, outgoing), { i }))
    .filter(site => ACTIVE[site.i]!.longitude <= ACTIVE[bay]!.longitude)
    .toSorted((a, b) => ACTIVE[a.i]!.longitude - ACTIVE[b.i]!.longitude)
  const chosen = STEPS.map((at, i) => ({
    at,
    mark: node('circle', { fill: 'none', stroke: frame.BLUE, 'stroke-width': 3 }, layer),
    site: sites[Math.round((i * (sites.length - 1)) / (STEPS.length - 1))]!
  }))
  const { cx, cy } = chosen.at(-1)!.site
  const head = [
    from.querySelector('.tk-title')!.parentNode as SVGGElement,
    from.querySelector<SVGTextElement>('text.tk-end.tk-halo')!
  ].map(part => ({ copy: copyOf(part, from, layer), part }))
  return (ms, next, last) => {
    const u = rest(clamp((ms - 44) / 1956))
    const zoom = 7 ** (u ** 1.6)
    const [x, y] = look([cx, cy], u)
    const dx = lerp(x, LENS.cx, u) - x * zoom
    const dy = lerp(y, LENS.cy, u) - y * zoom
    const lands = ms >= END
    const placed = `translate(${fx(dx + cx * zoom)} ${fx(dy + cy * zoom)}) scale(${(zoom / 7).toFixed(4)})`
    next
      .querySelector('[data-map]')
      ?.setAttribute('transform', lands ? '' : `${placed} translate(${-LENS.cx} ${-LENS.cy})`)
    next.style.background = lands ? '' : 'transparent'
    last.style.transformOrigin = '0 0'
    last.style.transform = `translate(${svg.across(dx)}, ${svg.down(dy)}) scale(${zoom})`
    last.style.opacity = svg.opacityOf(1 - frame.move(ms, 1000, 2100))
    for (const { copy, part } of head) {
      away(part)
      copy.style.opacity = svg.opacityOf(1 - frame.move(ms, 500, 1000))
    }
    next.style.opacity = svg.opacityOf(frame.move(ms, 1000, 1500))
    for (const { at, mark, site } of chosen) {
      const f = clamp((ms - at) / (at === 1626 ? 380 : 260))
      frame.dot(mark, dx + site.cx * zoom, dy + site.cy * zoom, (site.w * zoom) / 2 + 9 + 22 * f)
      mark.style.opacity = svg.opacityOf(ms < at ? 0 : 1 - f)
    }
  }
}
