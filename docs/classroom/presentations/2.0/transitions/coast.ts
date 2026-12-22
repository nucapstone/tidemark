/**
 * The camera tracks the coast to Bar Harbor. The closing chart takes its
 * shore from the passes' rail, with each hub leaving on one note.
 */
import { type Point, clamp, distance, lerp, node } from '@tidemark/kit/drawing'

import { ACTIVE } from '../../stage/gauges.ts'
import { H, W } from '../../stage/schemas.ts'
import * as svg from '../../stage/svg.ts'
import * as geometry from '../../transition/geometry.ts'
import type { Reading } from '../../transition/take.ts'
import { fx, rest } from '../slides/motion.ts'
import * as network from '../slides/next-data.ts'
import { LENS } from '../slides/residual-lens.ts'
import * as frame from './frame.ts'

/**
 * Where the camera over slide 6 looks, in the slide's units, at each share of
 * its way to Bar Harbor, where it ends.
 */
const LOOKS = [
  [0, 488, 456],
  [0.392, 573, 496],
  [0.695, 779, 475]
] as const
const MARKS = [731, 838, 935, 1023, 1101, 1172, 1236, 1293, 1345, 1391]
const STEPS = [136, 406, 646, 882, 1126, 1626]

/**
 * The mean slope along the shore, with each of 32 columns of the frame
 * represented by its median so the islands of a single bay carry no extra
 * weight.
 */
function direction(points: Point[]) {
  const groups = Array.from({ length: 32 }, (): number[] => [])
  for (const [x, y] of points) {
    if (x >= 0 && x < W && y >= 0 && y < H) groups[Math.floor((x * groups.length) / W)]!.push(y)
  }
  const bins = groups.flatMap((ys, i) =>
    ys.length > 0
      ? [[((i + 0.5) * W) / groups.length, ys.toSorted((a, b) => a - b)[Math.floor(ys.length / 2)]!] as const]
      : []
  )
  const mx = bins.reduce((sum, [x]) => sum + x, 0) / bins.length
  const my = bins.reduce((sum, [, y]) => sum + y, 0) / bins.length
  const xx = bins.reduce((sum, [x]) => sum + (x - mx) ** 2, 0)
  const xy = bins.reduce((sum, [x, y]) => sum + (x - mx) * (y - my), 0)
  return { mx, my, slope: xy / xx }
}

/**
 * The point the camera looks at `u` of its way through `LOOKS` to `end`.
 */
function look(end: Point, u: number): Point {
  const looks = [...LOOKS, [1, ...end] as const]
  const i = Math.max(1, looks.findIndex(([at]) => at >= u))
  const [from, x0, y0] = looks[i - 1]!
  const [to, x1, y1] = looks[i]!
  const f = (u - from) / (to - from)
  return [lerp(x0, x1, f), lerp(y0, y1, f)]
}

/**
 * Follow the longest stretch of the mainland inside the frame. Splitting
 * the chart at each move keeps islands separate. The 600 samples are evenly
 * spaced along the shore, west to east.
 */
function mainland(d: string): Point[] {
  const runs: Point[][] = []
  for (const path of geometry.thinned(d, 0)) {
    let run: Point[] | undefined
    for (const point of path) {
      const [x, y] = point
      if (x < 0 || y < 0 || x > W || y > H) {
        run = undefined
        continue
      }
      if (!run) {
        run = []
        runs.push(run)
      }
      run.push(point)
    }
  }
  const first = runs.toSorted((a, b) => b.length - a.length)[0]!
  const shore = first[0]![0] < first.at(-1)![0] ? first : first.toReversed()
  const at = [0]
  for (let i = 1; i < shore.length; i++) at.push(at[i - 1]! + distance(shore[i]!, shore[i - 1]!))
  let j = 1
  return Array.from({ length: 600 }, (_, i) => {
    const d0 = (at.at(-1)! * i) / 599
    while (j < shore.length - 1 && at[j]! < d0) j++
    const f = (d0 - at[j - 1]!) / (at[j]! - at[j - 1]! || 1)
    const a = shore[j - 1]!
    const b = shore[j]!
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]
  })
}

/**
 * The ten hubs start at the nine pass locations and the proposed pass. A
 * sampled copy of the closing chart's own line bends into the shore.
 */
export function coast({ layer, to }: Reading): frame.Moment {
  const path = to.querySelector<SVGPathElement>('defs path[id*="shore"]')!
  const points = mainland(path.getAttribute('d')!)
  const { mx, my, slope } = direction(points)
  const { HUB_AT, RAIL, ROW } = network
  const x0 = ROW.hub0
  const x1 = ROW.newHub
  const beads = [...HUB_AT.values(), x1].map((x, i) => ({
    at: MARKS[i]!,
    ball: node('circle', { fill: frame.BLUE }, layer),
    x
  }))
  const trace = node('polyline', { fill: 'none', stroke: frame.BLUE, 'stroke-width': 1.5 }, layer)
  const pen = svg.pointed(trace, points.length)
  return (ms, next, last) => {
    const turn = frame.move(ms, 150, 1795)
    const span = frame.move(ms, 700, 1795)
    const bend = frame.move(ms, 700, 1795)
    const tilt = Math.atan(slope) * turn
    const line = (u: number): number => lerp(lerp(x0, x1, u), u * W, span)
    const rise = (x: number): number => lerp(RAIL, my, turn) + (x - mx) * Math.tan(tilt)
    points.forEach(([x, y], i) => {
      const on = line(i / (points.length - 1))
      pen[i]!.x = lerp(on, x, bend)
      pen[i]!.y = lerp(rise(on), y, bend)
    })
    trace.style.opacity = svg.opacityOf(1 - frame.move(ms, 2000, 2400))
    trace.setAttribute('stroke-width', fx(lerp(4, 1.5, frame.move(ms, 1200, 1795))))
    for (const bead of beads) {
      const start = (bead.x - x0) / (x1 - x0)
      const u = frame.move(ms, bead.at - 520, bead.at)
      const bx = lerp(line(start), start < 0.5 ? -40 : W + 40, u)
      frame.dot(bead.ball, bx, rise(bx), lerp(16, 3, turn + (1 - turn) * u))
    }
    last.style.transformOrigin = frame.origin((x0 + x1) / 2, RAIL)
    last.style.transform = `rotate(${tilt}rad)`
    last.style.opacity = svg.opacityOf(1 - frame.move(ms, 0, 950))
    next.style.opacity = svg.opacityOf(frame.move(ms, 1100, 2400))
  }
}

/**
 * The slide draws gauges in catalog order. Rings mark them west to east as the
 * camera closes on the Bar Harbor anchor in the middle of the lens, while the
 * slide's head stays where it stands and fades.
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
  ]
  return (ms, next, last) => {
    const u = rest(clamp((ms - 44) / 1936))
    const zoom = 7 ** (u ** 1.6)
    const [x, y] = look([cx, cy], u)
    const dx = lerp(x, LENS.cx, u) - x * zoom
    const dy = lerp(y, LENS.cy, u) - y * zoom
    const radius = frame.move(ms, 700, 1900) * 100
    last.style.transformOrigin = '0 0'
    last.style.transform = `translate(${svg.across(dx)}, ${svg.down(dy)}) scale(${zoom})`
    last.style.opacity = svg.opacityOf(1 - frame.move(ms, 1000, 2100))
    const still = `matrix(${1 / zoom} 0 0 ${1 / zoom} ${fx(-dx / zoom)} ${fx(-dy / zoom)})`
    for (const mark of head) {
      mark.setAttribute('transform', still)
      mark.style.opacity = svg.opacityOf(1 - frame.move(ms, 500, 1000))
    }
    next.style.opacity = svg.opacityOf(frame.move(ms, 450, 1050))
    next.style.maskImage =
      `radial-gradient(circle at ${frame.origin(LENS.cx, LENS.cy)}, ` +
      `black ${Math.max(0, radius - 15)}%, transparent ${radius + 1}%)`
    for (const { at, mark, site } of chosen) {
      const f = clamp((ms - at) / (at === 1626 ? 380 : 260))
      frame.dot(mark, dx + site.cx * zoom, dy + site.cy * zoom, (site.w * zoom) / 2 + 9 + 22 * f)
      mark.style.opacity = svg.opacityOf(ms < at ? 0 : 1 - f)
    }
  }
}
