/**
 * The camera tracks the coast from slide 6 to Bar Harbor, where slide 7 opens.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'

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
/**
 * The time on the camera's clock at each time into the change, both in
 * milliseconds, read off the talk's video. The rings and fades run on the
 * change's own time.
 */
const PACE = [
  [0, 0],
  [200, 128],
  [300, 254],
  [400, 374],
  [500, 489],
  [600, 600],
  [700, 707],
  [800, 818],
  [900, 922],
  [1000, 1016],
  [1050, 1069],
  [1100, 1138],
  [1170, 1241],
  [1200, 1267],
  [1300, 1352],
  [1400, 1440],
  [1600, 1618],
  [1800, 1817],
  [2200, 2217]
] as const
const STEPS = [136, 406, 646, 882, 1126, 1626]

/**
 * The values `knots` give at `at`, each linear between the two knots around it,
 * where every knot is its position followed by its values.
 */
function along(at: number, knots: readonly (readonly [number, ...number[]])[]): number[] {
  const i = Math.max(
    1,
    knots.findIndex(([position]) => position >= at)
  )
  const [from, ...starts] = knots[i - 1]!
  const [to, ...stops] = knots[i]!
  const f = (at - from) / (to - from)
  return starts.map((start, k) => lerp(start, stops[k]!, f))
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
    const u = rest(clamp((along(ms, PACE)[0]! - 44) / 1956))
    const zoom = 7 ** (u ** 1.6)
    const [x, y] = along(u, [...LOOKS, [1, cx, cy]])
    const dx = lerp(x!, LENS.cx, u) - x! * zoom
    const dy = lerp(y!, LENS.cy, u) - y! * zoom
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
