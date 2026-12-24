/**
 * The chart's two bands turn into the casebook's tide staff and water. The
 * sea then fills the ledger of 27, whose three verdicts settle on Port Clyde.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'

import { opacityOf } from '../../stage/svg.ts'
import { copyOf } from '../../transition/look.ts'
import { away, type Reading, unclipCorner } from '../../transition/take.ts'
import type { Moment } from '../../transition/transition.ts'
import { SCENE } from '../slides/casebook-data.ts'
import { fx } from '../slides/motion.ts'
import * as frame from './frame.ts'
import { locator } from './tide-inset.ts'
import { shored, waterOf } from './tide-sea.ts'

export { bar } from './tide-bar.ts'

/**
 * How many ms ahead of the change's clock the video draws slide 9's coast,
 * count, and marks on their way to the casebook.
 */
const FLIGHT_LEAD = 20 / 3
const MALLETS = [430, 710, 990, 1270]

/**
 * The sea on one frame: its footing, its ends east and west, its mean height,
 * the tilt across it, the rise at its ends, and how far east its swell stands
 * of where the casebook's starts.
 */
interface Pool {
  bottom: number
  cup: number
  drift: number
  east: number
  mean: number
  tilt: number
  west: number
}

/**
 * A block on the veil with its top and footing measured from the stage head.
 */
function block(part: SVGRectElement, left: number, top: number, width: number, bottom: number): void {
  part.setAttribute('x', fx(left))
  part.setAttribute('y', fx(top))
  part.setAttribute('width', fx(width))
  part.setAttribute('height', fx(Math.max(0, bottom - top)))
}

/**
 * A rise to 1 over `rise` ms ending at `at`, then a fall to 0 over `fall` ms.
 */
function bump(ms: number, at: number, rise: number, fall: number): number {
  return ms < at ? frame.move(ms, at - rise, at) : 1 - frame.move(ms, at, at + fall)
}

/**
 * The dashed edge of one of slide 9's bands, copied into `parent`: a painter
 * that stretches it from the band's own box onto another, its stroke kept.
 *
 * Args:
 *   band : The band and its box on the stage.
 *   parent : The veil's group the copy is drawn in.
 *   slide : The slide the band is on.
 */
function carried(
  band: { el: Element; h: number; w: number; x: number; y: number },
  parent: Element,
  slide: SVGSVGElement
): (x: number, y: number, width: number, height: number, shown: number) => void {
  const edge = band.el.nextElementSibling as SVGPathElement
  const holder = node('g', {}, parent)
  copyOf(edge, slide, holder).firstElementChild!.setAttribute('vector-effect', 'non-scaling-stroke')
  return (x, y, width, height, shown) => {
    const [across, down] = [width / band.w, height / band.h]
    const [east, south] = [x - band.x * across, y - band.y * down]
    away(edge)
    holder.setAttribute('transform', `matrix(${across.toFixed(5)} 0 0 ${down.toFixed(5)} ${fx(east)} ${fx(south)})`)
    holder.style.opacity = opacityOf(shown)
  }
}

/**
 * Turns the board from the band's `fill` to paper as `f` runs.
 */
function coat(board: SVGElement, f: number, fill: string): void {
  board.style.fill = `color-mix(in srgb, ${frame.PAPER} ${fx(100 * f)}%, ${fill})`
  board.style.strokeOpacity = opacityOf(f)
}

/**
 * Where a spring of `rate` and `damping` behind a push eased from `go` to
 * `land` stands at each ms, and how fast it moves there.
 */
function spring(damping: number, go: number, land: number, rate: number): (ms: number) => readonly [number, number] {
  const path: (readonly [number, number])[] = []
  let [at, speed] = [0, 0]
  for (let ms = 0; ms <= 2400; ms++) {
    path.push([at, speed])
    for (let step = 0; step < 4; step++) {
      speed += (rate * rate * (frame.move(ms + step / 4, go, land) - at) - 2 * damping * rate * speed) / 4
      at += speed / 4
    }
  }
  return ms => path[Math.round(Math.min(Math.max(ms, 0), 2400))]!
}

/**
 * A swell that rises from nothing and settles back as `e` runs from 0 to 1.
 */
function swing(e: number): number {
  return Math.sin(Math.PI * clamp(e)) ** 2
}

/**
 * A path along the sea's surface, `depth` under its mean, with waves `height`
 * tall.
 */
function surface({ bottom, cup, drift, east, mean, tilt, west }: Pool, depth: number, height: number): string {
  let d = ''
  for (let i = 0; i <= 192; i++) {
    const at = lerp(west, east, i / 192)
    const slope = (tilt * (at - (west + east) / 2)) / Math.max(1, (east - west) / 2)
    const ends = cup * (Math.exp((west - at) / 28) + Math.exp((at - east) / 28))
    const sine = height * Math.sin(((at - drift) * Math.PI) / 40)
    d += `${i ? 'L' : 'M'}${fx(at)} ${fx(Math.min(bottom - 1, mean + depth + sine + slope - ends))}`
  }
  return d
}

/**
 * The sea on each frame as it spreads and settles out of the low band.
 */
function pooled(low: { bottom: number; east: number; top: number; west: number }): (ms: number) => Pool {
  const { bed, water } = SCENE
  const risen = spring(0.55, 250, 1550, 0.008)
  const spread = spring(0.75, 200, 1300, 0.0075)
  const lean = 12 / Math.max(1e-6, ...Array.from({ length: 2400 }, (_, ms) => Math.abs(spread(ms)[1])))
  const toward = Math.sign(SCENE.left + SCENE.right - low.west - low.east) || 1
  return ms => {
    const [rose] = risen(ms)
    const [wider, speed] = spread(ms)
    return {
      bottom: lerp(low.bottom, bed, wider),
      cup: 5 * swing((ms - 250) / 1500),
      /* The swell runs at the casebook's speed, onto its start as the change ends. */
      drift: (SCENE.swell * (2400 - ms)) / 1000,
      east: lerp(low.east, SCENE.right, wider),
      mean: lerp(low.top, water, rose),
      tilt: lean * speed * toward,
      west: lerp(low.west, SCENE.left, wider)
    }
  }
}

/**
 * The sea drawn on the veil, its color and its lines taking the casebook's: the
 * group that holds it, and a painter of it on the frame's `pool`.
 */
function sheet(layer: Element, casebook: ReturnType<typeof waterOf>, band: string) {
  const shore = shored(layer)
  const body = node('g', { mask: shore.seen }, layer)
  const sea = node('path', {}, body)
  const flash = node('path', { fill: casebook.ink }, body)
  const gleam = 'color-mix(in srgb, #fff 70%, transparent)'
  const sheen = node('path', { fill: 'none', stroke: gleam, 'stroke-width': 2 }, body)
  const edge = node('path', { fill: 'none' }, body)
  const paint = (ms: number, pool: Pool): void => {
    const { bottom, east, west } = pool
    const amplitude = 4 * frame.move(ms, 250, 750) + 5 * swing((ms - 300) / 1500)
    const crested = surface(pool, 0, amplitude)
    const lined = frame.move(ms, 250, 750)
    const struck = bump(ms, 1880, 140, 260)
    const filled = `${crested}L${fx(east)} ${fx(bottom)}H${fx(west)}Z`
    shore.span(west, east, frame.move(ms, 250, 700))
    for (const part of [sea, flash]) part.setAttribute('d', filled)
    flash.style.opacity = opacityOf(0.3 * bump(ms, 250, 120, 280))
    sea.style.fill = `color-mix(in srgb, ${casebook.body} ${fx(100 * frame.move(ms, 120, 500))}%, ${band})`
    sheen.setAttribute('d', surface(pool, 7, amplitude))
    sheen.style.opacity = opacityOf(0.55 * frame.move(ms, 250, 650))
    edge.setAttribute('d', crested)
    edge.style.stroke = `color-mix(in srgb, ${casebook.ink} ${fx(100 * lined)}%, ${frame.BLUE})`
    edge.style.strokeWidth = fx(lerp(1.5, 4, lined) + 2.5 * struck)
    edge.style.opacity = opacityOf(lined)
  }
  return { body, paint }
}

/**
 * The slide's staff and sea come in on their own clock, inside the slide's,
 * and the veil's `parts` give way to them over the second half of that rise.
 * The painter returns how far the slide has come in.
 */
function handover(parts: SVGElement[], to: SVGSVGElement): (ms: number) => number {
  const scene = to.querySelector('[data-tide]')
  return ms => {
    const slide = frame.move(ms, 1300, 2200)
    const drawn = frame.move(ms, 1700, 2250)
    const gone = opacityOf(1 - clamp((drawn - 0.5) / 0.5))
    for (const part of parts) part.style.opacity = gone
    away(scene, false, slide && Math.min(1, drawn / slide))
    return slide
  }
}

/**
 * The four decimeter marks in `parent`, one to a mallet: their parts, and a
 * painter of them on a board `width` wide from `x`, its top at `y`.
 */
function tallied(parent: Element) {
  const marks = MALLETS.map((at, i) => ({ at, rung: 3 * i + 1, tick: node('rect', { fill: frame.INK }, parent) }))
  return {
    parts: marks.map(mark => mark.tick),
    paint(ms: number, x: number, y: number, width: number): void {
      for (const { at, rung, tick } of marks) {
        /* The marks ride the board's top, over its arc. */
        const line = y + SCENE.bed - SCENE.top + 7 - SCENE.cm * 10 * rung
        const pop = frame.move(ms, at - 110, at) * (1.35 - 0.35 * frame.move(ms, at, at + 220))
        block(tick, x, line - 2, width * 0.45 * pop, line + 2)
      }
    }
  }
}

/**
 * Four decimeter marks climb the staff on four mallets. The printed number
 * and the chart underneath the pins travel with the casebook's locator.
 */
export function staff(parts: Reading): Moment {
  const { from, layer, outgoing, to } = parts
  const casebook = waterOf(to)
  const [up, across] = [...from.querySelectorAll('rect.tk-tg-band')]
    .map(el => Object.assign(frame.bounds(el, outgoing), { el }))
    .toSorted((a, b) => b.h - a.h)
  const {
    bed,
    board: [left, right],
    top
  } = SCENE
  const low = { bottom: across!.y + across!.h, east: across!.x + across!.w, top: across!.y, west: across!.x }
  const fills = [up!, across!].map(({ el }) => getComputedStyle(el).fill)
  const poolAt = pooled(low)
  // A node added to the page between two style reads makes it resolve every style again.
  const made = node('g')
  const pour = sheet(made, casebook, fills[1]!)
  const board = node('rect', { stroke: frame.INK, 'stroke-width': 1.5 }, made)
  const [upright, level] = [carried(up!, made, from), carried(across!, made, from)]
  const marks = tallied(made)
  const inset = locator({ ...parts, layer: made })
  const yielding = handover([board, pour.body, ...marks.parts], to)
  unclipCorner(parts.defs, layer, parts.veil)
  layer.append(...made.children)
  return (ms, next, last) => {
    const now = ms + frame.LEAD
    const f = frame.move(now, 150, 1350)
    const x = lerp(up!.x, left, f)
    const lift = 40 * Math.sin(Math.PI * f)
    const y = lerp(up!.y, top, f) - lift
    const w = lerp(up!.w, right - left, f)
    // The board's foot sits 40 under the sea bed, and the water's footing cuts it off there.
    const base = lerp(up!.y + up!.h, bed + 40, f) - lift
    const pool = poolAt(now)
    pour.paint(now, pool)
    casebook.hold(pool.drift)
    inset(ms + FLIGHT_LEAD)
    away(up!.el)
    away(across!.el)
    block(board, x, y, w, Math.min(base, pool.bottom))
    coat(board, f, fills[0]!)
    upright(x, y, w, base - y, 1 - frame.move(now, 150, 650))
    level(pool.west, pool.mean, pool.east - pool.west, pool.bottom - pool.mean, 1 - frame.move(now, 190, 550))
    marks.paint(now, x, y, w)
    last.style.opacity = opacityOf(1 - frame.move(now, 80, 730))
    next.style.opacity = opacityOf(yielding(now))
    layer.style.opacity = opacityOf(1 - frame.move(now, 2200, 2400))
  }
}
