/**
 * The camera tracks the coast to Bar Harbor. The closing chart takes its
 * shore from the passes' rail, with each hub leaving on one mark of the sound.
 */
import { type Point, clamp, distance, lerp, node } from '@tidemark/kit/drawing'

import { ACTIVE } from '../../stage/gauges.ts'
import { BOX, H, W } from '../../stage/schemas.ts'
import * as svg from '../../stage/svg.ts'
import * as geometry from '../../transition/geometry.ts'
import { away, type Reading } from '../../transition/take.ts'
import { fx, rest } from '../slides/motion.ts'
import * as network from '../slides/next-data.ts'
import { LENS } from '../slides/residual-lens.ts'
import * as frame from './frame.ts'

/* Where the low chord of the move's sound starts. */
const CHORD = 1795
const MARKS = [731, 838, 935, 1023, 1101, 1172, 1236, 1293, 1345, 1391]
const RUN = 520
const STEPS = [136, 406, 646, 882, 1126, 1626]
const STRETCH = 700
const SWING = 150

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
 * The stretch of the shore's least-squares line that crosses the frame, as the
 * center, half-length and slant the rail swings to.
 */
function crossing({ mx, my, slope }: ReturnType<typeof direction>) {
  const a = Math.atan(slope)
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const reach = (at: number, step: number, size: number) =>
    [-at / step, (size - at) / step].toSorted((p, q) => p - q)
  const across = reach(mx, cos, W)
  const down = reach(my, sin, H)
  const near = Math.max(across[0]!, down[0]!)
  const far = Math.min(across[1]!, down[1]!)
  const middle = (near + far) / 2
  return { a, h: (far - near) / 2, x: mx + cos * middle, y: my + sin * middle }
}

/**
 * When a move from `start` must end to come within half a unit of its full
 * `span` on the low chord.
 */
const settling = (span: number, start: number): number =>
  start + (CHORD - start) / (1 - Math.cbrt(0.5 / (4 * Math.max(span, 1))))

/**
 * Slide 12's rail swings to the run of the coast, reaches the frame's edges
 * and bends into the closing chart's own shore. Each hub shrinks to a bead and
 * runs off along the straight rail, the outermost first.
 */
export function coast({ from, layer, to }: Reading): frame.Moment {
  const { RAIL, ROW } = network
  const path = to.querySelector<SVGPathElement>('defs path[id*="shore"]')!
  const points = mainland(path.getAttribute('d')!)
  const end = crossing(direction(points))
  const ink = getComputedStyle(to.querySelector(`use[href="#${path.id}"]`)!).stroke
  const rail = from.querySelector(`path[d^="M${ROW.rail} ${RAIL}H"]`)!
  const pen = getComputedStyle(rail).stroke
  const rings = [...from.querySelectorAll(`circle[cy="${RAIL}"]`)]
  const middle = (ROW.rail + BOX.right) / 2
  const half = (BOX.right - ROW.rail) / 2
  const swung = settling(Math.hypot(end.x - middle, end.y - RAIL) + end.h * Math.abs(end.a), SWING)
  const bent = settling(
    Math.max(
      ...points.map(([x, y]) => Math.abs((x - end.x) * Math.sin(end.a) - (y - end.y) * Math.cos(end.a)))
    ),
    STRETCH
  )

  const railAt = (ms: number) => {
    const s = frame.move(ms, SWING, swung)
    const a = end.a * s
    return {
      cos : Math.cos(a),
      h   : lerp(half, end.h + 40, frame.move(ms, STRETCH, CHORD)),
      sin : Math.sin(a),
      x   : lerp(middle, end.x, s),
      y   : lerp(RAIL, end.y, s)
    }
  }
  const beadAt = (ms: number, offset: number, start: number) => {
    const run = frame.move(ms, start, start + RUN)
    const { cos, sin, x, y } = railAt(ms)
    const along = offset * (1 + 1.6 * run)
    const bx = x + cos * along
    const by = y + sin * along
    return { gone: run >= 1 || bx < -10 || bx > W + 10 || by < -10 || by > H + 10, x: bx, y: by }
  }

  const trace = node(
    'polyline',
    { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    layer
  )
  const vertices = svg.pointed(trace, points.length)
  const beads = rings
    .filter(ring => ring.hasAttribute('stroke'))
    .map(ring => ({ offset: Number(ring.getAttribute('cx')) - middle, stroke: getComputedStyle(ring).stroke }))
    .toSorted((a, b) => Math.abs(b.offset) - Math.abs(a.offset))
    .map(({ offset, stroke }, i) => {
      /* Halve toward the start that carries this bead off the rail on its beacon mark. */
      const mark = MARKS[i]!
      let low = mark - RUN
      let start: number = mark
      for (let step = 0; step < 12; step++) {
        const between = (low + start) / 2
        if (beadAt(mark, offset, between).gone) low = between
        else start = between
      }
      return { ball: node('circle', { stroke }, layer), offset, start }
    })

  return (ms, next, last) => {
    const { cos, h, sin, x, y } = railAt(ms)
    const bend = frame.move(ms, STRETCH, bent)
    points.forEach(([px, py], i) => {
      const u = h * ((2 * i) / (points.length - 1) - 1)
      vertices[i]!.x = lerp(x + cos * u, px, bend)
      vertices[i]!.y = lerp(y + sin * u, py, bend)
    })
    const k = frame.move(ms, 1200, CHORD)
    trace.style.stroke = `color-mix(in srgb, ${ink} ${fx(k * 100)}%, ${pen})`
    trace.style.strokeWidth = `${fx(lerp(2.5, 1.5, k))}px`
    trace.style.opacity = svg.opacityOf(lerp(1, 0.6, k))

    const shrink = frame.move(ms, SWING, SWING + 700)
    for (const { ball, offset, start } of beads) {
      const bead = beadAt(ms, offset, start)
      frame.dot(ball, bead.x, bead.y, lerp(20, 3, shrink))
      ball.style.fill = shrink > 0.5 ? ink : frame.PAPER
      ball.style.strokeWidth = `${fx(lerp(2, 0, shrink))}px`
      ball.style.display = bead.gone ? 'none' : ''
    }
    for (const part of [rail, ...rings]) away(part)

    const turned = frame.move(ms, 0, 950)
    last.style.transformOrigin = frame.origin(middle, RAIL)
    last.style.transform = `rotate(${-9 * turned}deg) scale(${lerp(1, 0.96, turned)})`
    last.style.opacity = svg.opacityOf(1 - turned)
    const come = frame.move(ms, 1100, 2400)
    next.style.opacity = svg.opacityOf(come)
    next.style.transform = come < 1 ? `scale(${lerp(1.03, 1, come)})` : ''
  }
}

/**
 * The slide draws gauges in catalog order. The camera follows them west to
 * east, stopping at the Bar Harbor anchor in the middle of the lens.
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
  const pan = geometry.spline(
    chosen.map(({ site }) => [site.cx, site.cy]),
    512
  )
  return (ms, next, last) => {
    const u = rest(clamp((ms - 44) / 1936))
    const zoom = 6 ** (u ** 1.6)
    const [x, y] = pan[Math.round(u * (pan.length - 1))]!
    const dx = lerp(x, LENS.cx, u) - x * zoom
    const dy = lerp(y, LENS.cy, u) - y * zoom
    const radius = frame.move(ms, 700, 1900) * 100
    last.style.transformOrigin = '0 0'
    last.style.transform = `translate(${svg.across(dx)}, ${svg.down(dy)}) scale(${zoom})`
    last.style.opacity = svg.opacityOf(1 - frame.move(ms, 1000, 2100))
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
