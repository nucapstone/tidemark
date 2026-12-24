/**
 * The 167 Bar Harbor passes leave their columns in four breaths, for the next
 * slide to rain them back into its opening swarm. On the handoff after, every
 * visible anchor pass streams to a mark on the first chart scale.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'
import { bisector, group } from 'd3-array'

import { opacityOf } from '../../stage/svg.ts'
import { matrixOf } from '../../transition/geometry.ts'
import { afterwards, away, type Reading } from '../../transition/take.ts'
import type { Moment } from '../../transition/transition.ts'
import { fx, put } from '../slides/motion.ts'
import { REGIONS, TARGETS, view } from '../slides/targets-data.ts'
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
 * A mark's size a `share` into its growth, overshooting by 18.5% two thirds of
 * the way and standing still at both ends.
 */
const grown = (share: number): number => {
  const x = clamp(share)
  return 1 - (1 - x) ** 3 * (1 + 3 * x) + 6 * x * x * (1 - x) ** 2
}

/**
 * A number from none to one, fixed for each pass `k` under `salt`.
 */
const seeded = (k: number, salt: number): number => Math.abs((Math.sin(k * salt) * 43758.5453) % 1)

/**
 * A swell from none to one and back over `length` milliseconds about `at`.
 */
const swell = (ms: number, at: number, length: number): number =>
  Math.sin(Math.PI * clamp((ms - at) / length + 0.5)) ** 2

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
  ceiling: (x: number) => number,
  passes: T[]
): (T & { k: number; rank: number; x: number; y: number })[] {
  const width = passes[0]!.w
  const columns = group(
    passes.map((pass, k) => Object.assign(pass, { k })).toSorted((a, b) => a.cx - b.cx),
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
    .map(d => Object.assign(d, { rank: 0.7 * (1 - (low - d.y) / tall) + 0.3 * drift(d.k) }))
    .toSorted((a, b) => a.rank - b.rank)
}

/**
 * The top dots leave first, and the next slide drops the passes back as its
 * running count takes them in.
 */
export function rain({ from, layer, outgoing }: Reading): Moment {
  const passes = [...from.querySelectorAll('circle.tk-rs-dot:not(.tk-rs-left)')].map(el =>
    Object.assign(frame.bounds(el, outgoing), { el, fill: getComputedStyle(el).fill })
  )
  const vapor = stacks(profile(from.querySelector<SVGPathElement>('.tk-rs-curve')!, from), passes)
  const draw = vapor.map(({ el, fill, k, w, x, y }, i) => {
    const note = NOTES[Math.ceil(((i + 1) * NOTES.length) / vapor.length) - 1]!
    const off = note - 600 * 0.897
    const ball = node('circle', { fill: fill }, layer)
    const [swayed, risen] = [16 * drift(k + 400) - 8, 150 + 120 * drift(k + 1200)]
    let placed = -1
    let lit = ''
    return (ms: number): void => {
      const f = clamp((ms - off) / 600)
      const lift = f * f * (3 - 2 * f)
      const early = lerp(0, 0.75, 1 - (1 - clamp((ms - 121) / 300)) ** 3)
      const bright = early + (1 - early) * clamp((ms - (note - 120)) / 120)
      const light = opacityOf(ms <= note ? bright : 1 - frame.move(ms, note, note + 160))
      away(el)
      // A dot at rest or already gone keeps what it has, so its frame draws nothing again.
      if (lift !== placed) {
        placed = lift
        frame.dot(ball, x + swayed * lift, y - risen * lift, (w / 2) * (1 - 0.65 * lift))
      }
      if (light !== lit) ball.style.opacity = lit = light
    }
  })
  return (ms, next) => {
    // Chrome darkens the page behind a whole slide layer at an opacity just under 1.
    away(from, false, 1 - frame.move(ms, 100, 1000))
    next.style.opacity = opacityOf(frame.move(ms, 900, 1600))
    for (const paint of draw) paint(ms)
  }
}

/**
 * The chart drops its marks from the top down. Assign each the same note on
 * the run, give each note left over to the most isolated mark that stood three
 * notes before it, then sort across the page to keep flights from crossing.
 */
function targets(to: SVGSVGElement, layer: SVGGElement) {
  const first = view(0)
  const marks = TARGETS.filter(target => !target.far)
    .map(target => ({ region: target.region, x: first.sx(target.off), y: first.sy(target.mad) }))
    .toSorted((a, b) => a.y - b.y || a.x - b.x)
  const sites = marks.map(({ region, x, y }, i) => {
    const note = Math.round((i * (RUN.length - 1)) / (marks.length - 1))
    return { again: undefined as number | undefined, mark: copied(REGIONS[region].hue, to), note, passes: 0, x, y }
  })
  // One append after every style is read, since appending between reads restyles the page for each mark.
  layer.append(...sites.map(site => site.mark))
  const apart = (site: (typeof sites)[number]): number =>
    Math.min(...sites.filter(o => o !== site).map(o => Math.hypot(o.x - site.x, o.y - site.y)))
  const lonely = sites.toSorted((a, b) => apart(b) - apart(a))
  RUN.forEach((_, k) => {
    if (sites.some(site => site.note === k)) return
    const site = lonely.find(o => o.note <= k - 3 && o.again === undefined)
    if (site) site.again = k
  })
  return sites.toSorted((a, b) => a.x - b.x)
}

/**
 * Each anchor pass flies to a mark, a share of them landing on the mark's
 * note and the rest spread evenly over the run, and each mark grows past its
 * size on its note, swells on a second, and swells with the rest at the end.
 */
export function stream({ from, incoming, layer, outgoing, to }: Reading): Moment {
  const slides = [incoming, outgoing]
  const release = (): void => {
    for (const slide of slides) slide.style.willChange = ''
  }
  const passes = [...from.querySelectorAll('circle.tk-ys-fill')]
    .filter(el => shown(el, from) && getComputedStyle(el).fillOpacity !== '0')
    .map((el, k) => Object.assign(frame.bounds(el, outgoing), { el, fill: getComputedStyle(el).fill, k }))
    .filter(d => d.w > 0)
    .toSorted((a, b) => a.cx - b.cx)
  const sites = targets(to, layer)
  const flights = passes.map((pass, i) => {
    const end = sites[Math.floor((i * sites.length) / passes.length)]!
    const note = RUN[end.again !== undefined && end.passes++ % 2 ? end.again : end.note]!
    const late = seeded(pass.k, 39.3467)
    return Object.assign(pass, { arrive: note + 24 * late - 12, end, late, note, seed: seeded(pass.k, 12.9898) })
  })
  const punctual = new Set(
    [...group(flights, flight => flight.note).values()].flatMap(mine =>
      mine.toSorted((a, b) => seeded(a.k, 78.233) - seeded(b.k, 78.233)).slice(0, Math.round(0.25 * mine.length))
    )
  )
  const free = flights.filter(flight => !punctual.has(flight)).toSorted((a, b) => a.note - b.note || a.late - b.late)
  free.forEach((flight, i) => {
    flight.arrive = 650 + (1350 * (i + 0.5 + 0.8 * (flight.seed - 0.5))) / free.length
  })
  const draw = flights.map(({ arrive, cx, cy, el, end, fill, seed, w }) => {
    const length = Math.min(arrive - 325, 420 + 340 * seed)
    const start = arrive - length
    const mark = node('circle', { fill: fill }, layer)
    return (ms: number): void => {
      const share = clamp((ms - start) / length)
      const f = frame.move(ms, start, arrive)
      const y = lerp(cy, end.y, f) - Math.sin(Math.PI * f) * (60 + 90 * seed)
      const r = (w / 2) * (1 + 0.45 * swell(ms, 250, 200)) * (1 - frame.move(share, 0.55, 1))
      frame.dot(mark, lerp(cx, end.x, f), y, r)
      mark.style.opacity = opacityOf(share < 1 ? 1 : 0)
      away(el)
    }
  })
  return (ms, next, last) => {
    afterwards(release)
    // Each slide stands still here, so its compositing layer is drawn once and only faded.
    for (const slide of slides) slide.style.willChange = 'transform'
    last.style.opacity = opacityOf(1 - frame.move(ms, 250, 725))
    next.style.opacity = opacityOf(frame.move(ms, 890, 2065))
    for (const paint of draw) paint(ms)
    for (const { again, mark, note, x, y } of sites) {
      const second = again === undefined ? 0 : swell(ms, RUN[again]!, 160)
      const size = grown((ms - RUN[note]!) / 300 + 2 / 3) * (1 + 0.25 * second) * (1 + 0.12 * swell(ms, 2065, 240))
      put(mark, 'transform', `translate(${fx(x)} ${fx(y)}) scale(${size.toFixed(3)})`)
      mark.style.opacity = opacityOf(1 - frame.move(ms, 2210, 2400))
    }
  }
}
