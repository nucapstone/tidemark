/**
 * The 167 Bar Harbor passes leave their columns in four breaths. The same
 * observations fall as rain into the opening swarm. On the next handoff
 * every visible anchor pass streams to a mark on the first chart scale.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'
import { bisector, group }   from 'd3-array'

import { opacityOf } from '../../stage/svg.ts'
import { matrixOf } from '../../transition/geometry.ts'
import { away, type Reading } from '../../transition/take.ts'
import type { Moment } from '../../transition/transition.ts'
import { fx } from '../slides/motion.ts'
import { REGIONS, TARGETS, view } from '../slides/targets-data.ts'
import { RADIUS } from '../slides/yardstick-data.ts'
import * as frame from './frame.ts'

const NOTES = [742, 892, 1042, 1192]
const RUN = [725, 890, 1015, 1125, 1220, 1305, 1380, 1455, 1525, 1595, 1650, 1710, 1770, 1820, 1875]

/**
 * The horizontal drift of a rising dot, fixed across seeks.
 */
const drift = (k: number): number => {
  const h = Math.sin(k * 91.7 + 3.1) * 43758.5453
  return h - Math.floor(h)
}

/**
 * A copy of the chart's mark in `hue` on `slide`, wearing the inks it has
 * there, without the layers that arrive later.
 */
function copied(hue: string, slide: SVGSVGElement): SVGGElement {
  const sample = slide.querySelector(`.tk-tg-touch[stroke-width="1.8"][style*="${hue}"]`)!.parentElement!
  const mark = sample.cloneNode(true) as SVGGElement
  const parts = [...mark.querySelectorAll<SVGElement>('*')]
  sample.querySelectorAll('*').forEach((source, k) => {
    const { fill, stroke, strokeWidth } = getComputedStyle(source)
    Object.assign(parts[k]!.style, { fill, stroke, strokeWidth })
  })
  for (const part of mark.querySelectorAll('.tk-tg-disc, .tk-tg-wash, .tk-tg-miss')) part.remove()
  return mark
}

/**
 * Whether `part` shows at half strength or more inside `slide`.
 */
function shown(part: Element, slide: Element): boolean {
  for (let at: Element | null = part; at && at !== slide; at = at.parentElement) {
    if (Number(getComputedStyle(at).opacity) < 0.5) return false
  }
  return true
}

/**
 * A drop falling to `end` by `hit`, narrow in flight and round as it lands,
 * then the ring it leaves.
 */
function splashing(end: ReturnType<typeof frame.bounds>, fill: string, hit: number, layer: SVGGElement) {
  const drop = node('ellipse', { fill: fill }, layer)
  const ring = node('ellipse', { fill: 'none', stroke: fill, 'stroke-width': 1.2 }, layer)
  return (ms: number): void => {
    const share = clamp((ms - (hit - 420)) / 420)
    const fall = share * share * (3 - 2 * share)
    const splash = clamp((ms - hit) / 200)
    const spread = 1 - (1 - splash) ** 3
    drop.setAttribute('cx', fx(end.cx))
    drop.setAttribute('cy', fx(lerp(236, end.cy, fall)))
    drop.setAttribute('rx', ((end.w / 2) * lerp(0.75, 1, fall)).toFixed(2))
    drop.setAttribute('ry', ((end.w / 2) * lerp(1.9, 1, fall)).toFixed(2))
    drop.style.opacity = opacityOf(Math.min(share * 4, 1 - frame.move(ms, 1550, 1600)))
    ring.setAttribute('cx', fx(end.cx))
    ring.setAttribute('cy', fx(end.cy + end.w * 0.3))
    ring.setAttribute('rx', ((end.w / 2) * (1 + 3.2 * spread)).toFixed(2))
    ring.setAttribute('ry', ((end.w / 2) * (0.4 + 0.9 * spread)).toFixed(2))
    ring.style.opacity = opacityOf(splash > 0 && splash < 1 ? 0.7 * (1 - splash) : 0)
  }
}

/**
 * The height of `curve` at any distance across `svg`, read off points spaced
 * evenly along it and held level past its ends.
 */
function profile(curve: SVGPathElement, svg: SVGSVGElement): (x: number) => number {
  const matrix = matrixOf(curve, svg)
  const length = curve.getTotalLength()
  const points = Array.from({ length: 240 }, (_, k) =>
    matrix.transformPoint(curve.getPointAtLength((length * k) / 239))
  ).toSorted((a, b) => a.x - b.x)
  return x => {
    const k = clamp(bisector((point: DOMPoint) => point.x).left(points, x), 1, points.length - 1)
    const [a, b] = [points[k - 1]!, points[k]!]
    return lerp(a.y, b.y, clamp((x - a.x) / Math.max(1e-6, b.x - a.x)))
  }
}

/**
 * The passes stacked into columns one dot wide, ranked to lift tops first. A
 * column too tall for the room under `ceiling` closes its spacing to fit.
 */
function stacks<T extends { cx: number; cy: number; w: number }>(
  ceiling : (x: number) => number,
  passes  : T[]
): (T & { k: number; rank: number; x: number; y: number })[] {
  const width = passes[0]!.w
  const columns = group(
    passes.toSorted((a, b) => a.cx - b.cx),
    pass => Math.round(pass.cx / width) * width
  )
  const column = [...columns].flatMap(([x, list]) => {
    const base = list[0]!.cy
    const room = base - Math.min(base, ceiling(x) + width / 2 + 2)
    const gap = Math.min(width, room / Math.max(1, list.length - 1))
    return list.map((pass, level) => Object.assign(pass, { x: x, y: base - level * gap }))
  })
  const low = Math.max(...column.map(d => d.y))
  const tall = Math.max(1, low - Math.min(...column.map(d => d.y)))
  return column
    .map((d, k) => Object.assign(d, { k: k, rank: 0.7 * (1 - (low - d.y) / tall) + 0.3 * drift(k) }))
    .toSorted((a, b) => a.rank - b.rank)
}

/**
 * The top dots leave first. Every drop ends on its own point on the new
 * horizontal axis before the slide's running count takes over.
 */
export function rain({ from, incoming, layer, outgoing, to }: Reading): Moment {
  const passes = [...from.querySelectorAll('circle.tk-rs-dot:not(.tk-rs-left)')].map(el =>
    Object.assign(frame.bounds(el, outgoing), { el, fill: getComputedStyle(el).fill })
  )
  const drops = [...to.querySelectorAll('circle.tk-ys-fill[cx]')].filter(el => Number(el.getAttribute('r')) === RADIUS)
  const vapor = stacks(profile(from.querySelector<SVGPathElement>('.tk-rs-curve')!, from), passes)
  const draw = vapor.map(({ el, fill, k, w, x, y }, i) => {
    const note = NOTES[Math.floor((i * NOTES.length) / vapor.length)]!
    const off = note - 600 * 0.897
    const ball = node('circle', { fill: fill }, layer)
    const splash = splashing(frame.bounds(drops[i]!, incoming), fill, 1100 + (450 * i) / vapor.length, layer)
    return (ms: number): void => {
      const f = clamp((ms - off) / 600)
      const lift = f * f * (3 - 2 * f)
      const early = lerp(0, 0.75, 1 - (1 - clamp((ms - 121) / 300)) ** 3)
      const bright = early + (1 - early) * clamp((ms - (note - 120)) / 120)
      away(el)
      frame.dot(
        ball,
        x + (16 * drift(k + 400) - 8) * lift,
        y - (150 + 120 * drift(k + 1200)) * lift,
        (w / 2) * (1 - 0.65 * lift)
      )
      ball.style.opacity = opacityOf(ms <= note ? bright : 1 - frame.move(ms, note, note + 160))
      splash(ms)
    }
  })
  return (ms, next, last) => {
    last.style.opacity = opacityOf(1 - frame.move(ms, 121, 820))
    next.style.opacity = opacityOf(frame.move(ms, 800, 1540))
    for (const paint of draw) paint(ms)
  }
}

/**
 * The chart drops its marks from the top down. Assign each the same note on
 * the run, then sort across the page to keep flights from crossing.
 */
export function stream({ from, layer, outgoing, to }: Reading): Moment {
  const first = view(0)
  const marks = TARGETS.filter(target => !target.far)
    .map(target => ({ region: target.region, x: first.sx(target.off), y: first.sy(target.mad) }))
    .toSorted((a, b) => a.y - b.y || a.x - b.x)
  const sites = marks
    .map(({ region, x, y }, i) => {
      const mark = copied(REGIONS[region].hue, to)
      layer.append(mark)
      return { at: RUN[Math.round((i * (RUN.length - 1)) / (marks.length - 1))]!, mark, x, y }
    })
    .toSorted((a, b) => a.x - b.x)
  const dots = [...from.querySelectorAll('circle.tk-ys-fill')]
    .filter(el => shown(el, from))
    .map(el => Object.assign(frame.bounds(el, outgoing), { el }))
    .filter(d => d.w > 0 && d.cx >= 386 && d.cx <= 1512)
    .toSorted((a, b) => a.cx - b.cx)
  const draw = dots.map(({ cx, cy, el, w }, k) => {
    const end = sites[Math.floor((k * sites.length) / dots.length)]!
    const at = end.at - 400 - 170 * drift(k)
    const mark = node('circle', { fill: getComputedStyle(el).fill }, layer)
    const height = 30 + drift(k + 1) * 60
    return (ms: number): void => {
      const f = frame.move(ms, at, end.at)
      const y = lerp(cy, end.y, f) - Math.sin(Math.PI * f) * height
      frame.dot(mark, lerp(cx, end.x, f), y, w / 2)
      mark.style.opacity = opacityOf(1 - f ** 4)
      away(el)
    }
  })
  return (ms, next, last) => {
    last.style.opacity = opacityOf(1 - frame.move(ms, 250, 725))
    next.style.opacity = opacityOf(frame.move(ms, 890, 2065))
    for (const paint of draw) paint(ms)
    for (const { at, mark, x, y } of sites) {
      const growth = frame.move(ms, at - 170, at + 130)
      const pulse = Math.sin(Math.PI * clamp((ms - 1900) / 330))
      const size = growth * (1 + pulse * 0.3)
      mark.setAttribute('transform', `translate(${fx(x)} ${fx(y)}) scale(${size.toFixed(3)})`)
      mark.style.opacity = opacityOf(growth * (1 - frame.move(ms, 2210, 2400)))
    }
  }
}
