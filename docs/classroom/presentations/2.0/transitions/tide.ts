/**
 * The chart's two bands turn into the casebook's tide staff and water. The
 * sea then fills the ledger of 27, whose three verdicts settle on Port Clyde.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'
import { least, mean, sum }  from 'd3-array'

import * as schemas from '../../stage/schemas.ts'
import { opacityOf, ramp, uid }           from '../../stage/svg.ts'
import { away, type Reading }             from '../../transition/take.ts'
import type { Moment }                    from '../../transition/transition.ts'
import { LOCATOR, PLACES, SCENE }         from '../slides/casebook-data.ts'
import { fx }                             from '../slides/motion.ts'
import { BASE, BIG }                      from '../slides/next-data.ts'
import { framed }                         from '../slides/targets-coast.ts'
import * as ledger                        from '../slides/tried-data.ts'
import * as frame                         from './frame.ts'

const COLUMNS = [
  [439, 842],
  [609, 1087],
  [859, 1342]
] as const
const COUNT = ledger.ROWS.reduce((sum, row) => sum + row.n, 0)
const LAND = [1035, 1100, 1186, 1301, 1366, 1440, 1525, 1606, 1856]
const MALLETS = [430, 710, 990, 1270]
/** The casebook's apricot, as dark as it shows a miss. */
const SHOWN_APRICOT = 'var(--tm-apricot-shown)'
/** The parts of an element's look a copy in the veil carries with it. */
const LOOK = [
  'display', 'fill', 'fill-opacity', 'font-family', 'font-size', 'font-style', 'font-weight', 'letter-spacing',
  'opacity', 'paint-order', 'stroke', 'stroke-dasharray', 'stroke-linejoin', 'stroke-opacity', 'stroke-width',
  'text-anchor', 'visibility'
]
/** The dividers that land short, by place from the floor, and the sound that opens each. */
const OPENS: Partial<Record<number, number>> = {
  2: 1070,
  5: 1136,
  11: 1350,
  14: 1421,
  19: 1570,
  20: 1541,
  23: 1651,
  25: 1891
}
/** The stops that fade the casebook sea's west and east edges, as offsets and opacities. */
const SHORE = [[0, 0], [0.09, 1], [0.9, 1], [1, 0]] as const
/** The casebook sea's still lines, each its depth under the surface and its opacity. */
const SWELLS = [
  [30, 0.35],
  [62, 0.22],
  [96, 0.14]
] as const
/** The sounds that turn each still line to the page's color, west to east. */
const TURNS = [
  [145, 165, 185, 210],
  [346, 365, 381, 416],
  [435, 481, 515, 545]
] as const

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
 * The inks of the casebook's sea on `slide`: its body and the line on top.
 */
function waterOf(slide: SVGSVGElement): { body: string; ink: string } {
  const pen = slide.querySelector('.tk-cb-pen')!
  const body = pen.parentElement!.querySelector('path[style*="color-mix"]')!
  return { body: getComputedStyle(body).fill, ink: getComputedStyle(pen).stroke }
}

/**
 * A copy of `part` wearing the look its slide's sheet gives it, which the veil
 * sits outside of.
 */
function inked(part: Element): Element {
  const copy = part.cloneNode(true) as Element
  const made = [copy, ...copy.querySelectorAll('*')]
  for (const [i, own] of [part, ...part.querySelectorAll('*')].entries()) {
    const look = getComputedStyle(own)
    for (const property of LOOK) {
      const value = look.getPropertyValue(property)
      ;(made[i] as SVGElement).style.setProperty(property, value)
    }
    if (look.getPropertyValue('fill').startsWith('url(')) (made[i] as SVGElement).style.display = 'none'
  }
  return copy
}

/**
 * A miss as the casebook marks it: a ring on its post under a crossed badge.
 */
function missed(parent: Element): SVGGElement {
  const mark = node('g', {}, parent)
  node('path', { d: 'M0 14v15', stroke: frame.INK, 'stroke-width': 5, 'stroke-linecap': 'round' }, mark)
  node('circle', { r: 13, fill: frame.PAPER, stroke: SHOWN_APRICOT, 'stroke-width': 5 }, mark)
  node('circle', { cx: 18, cy: -23, r: 10, fill: SHOWN_APRICOT }, mark)
  node('path', { d: 'M14-27l8 8m0-8l-8 8', stroke: frame.PAPER, 'stroke-width': 2.5 }, mark)
  return mark
}

/**
 * The zoom that carries slide 9's shore onto the inset's, fitted on where each
 * draws the casebook's gauges, as a transform for each share of the way.
 */
function zoomed(pins: Element[]): (f: number) => string {
  const { at } = framed()
  const here = PLACES.map(at)
  const there = pins.map(pin => [Number(pin.getAttribute('cx')), Number(pin.getAttribute('cy'))] as const)
  const middle = (points: typeof there | typeof here): [number, number] => [
    mean(points, point => point[0])!,
    mean(points, point => point[1])!
  ]
  const [a, b] = [middle(here), middle(there)]
  const spread = (points: typeof there | typeof here, [x, y]: [number, number]): number =>
    sum(points, point => Math.hypot(point[0] - x, point[1] - y))
  const scale = spread(there, b) / spread(here, a)
  const [x, y] = [(b[0] - scale * a[0]) / (1 - scale), (b[1] - scale * a[1]) / (1 - scale)]
  return f => {
    const k = scale ** f
    return `translate(${fx(x * (1 - k))} ${fx(y * (1 - k))}) scale(${k.toFixed(4)})`
  }
}

/**
 * The coast closes into the casebook's inset, the count flies to the head of
 * the column, and the four misses leave their labels to stand under it.
 */
function locator({ from, layer, outgoing, to }: Reading): (ms: number) => void {
  const shore = from.querySelector('.tk-tg-shore')!
  const cover = node('g', {}, layer)
  const inset = node('g', {}, cover)
  const plate = to.querySelector('.plate')
  if (plate) inset.append(inked(plate))
  const cut = uid('inset')
  const clip = node('rect', { rx: 14 }, node('clipPath', { clipPathUnits: 'userSpaceOnUse', id: cut }, cover))
  const map = node('g', {}, node('g', { 'clip-path': `url(#${cut})` }, cover))
  const kept = shore.parentElement!
  const placed = kept.parentElement!.getAttribute('transform')!
  node('g', { 'clip-path': kept.getAttribute('clip-path')!, transform: placed }, map).append(inked(shore))
  const card = node('rect', { fill: 'none', rx: 14, stroke: frame.INK, 'stroke-opacity': 0.2 }, cover)
  for (const [key, value] of Object.entries(LOCATOR)) card.setAttribute(key, String(value))
  const source = from.querySelector('.tk-is-apricot')!
  const figure = frame.bounds(source, outgoing)
  const look = getComputedStyle(source)
  const size = Number.parseFloat(look.fontSize) || 60
  const count = node('text', { 'dominant-baseline': 'central', 'text-anchor': 'middle', text: '4' }, cover)
  count.style.fontFamily = look.fontFamily
  count.style.fontWeight = look.fontWeight
  const pins = [...to.querySelector('rect.tk-card')!.parentElement!.querySelectorAll('circle[r="4"]')]
  const cards = [...from.querySelectorAll('.tk-tg-chip')]
    .map(chip => ({ ...frame.bounds(chip, outgoing), chip }))
    .toSorted((a, b) => a.cx - b.cx)
  const sited = [...from.querySelectorAll('[data-far]')]
    .map(star => ({ ...frame.bounds(star, outgoing), star }))
  const marks = cards.map(({ chip, cx, cy }, i) => {
    const spot = pins[[3, 0, 1, 2][i]!]!
    const label = node('g', {}, cover)
    const tag = chip.parentElement!
    const lead = tag.previousElementSibling!
    const reach = frame.bounds(lead, outgoing)
    const end = [reach.cx > cx ? reach.x + reach.w : reach.x, reach.cy > cy ? reach.y + reach.h : reach.y] as const
    const site = least(sited, one => Math.hypot(one.cx - end[0], one.cy - end[1]))
    const [sx, sy] = site ? [site.cx, site.cy] : end
    label.append(inked(lead), inked(tag))
    const ring = node('circle', {
      cx: Number(spot.getAttribute('cx')),
      cy: Number(spot.getAttribute('cy')),
      r: 7,
      fill: frame.PAPER,
      stroke: SHOWN_APRICOT,
      'stroke-width': 3
    }, cover)
    const flown = node('g', {}, cover)
    if (site) flown.append(inked(site.star))
    const mark = missed(cover)
    return (ms: number): void => {
      const u = frame.move(ms, 400 + 70 * i, 2250 + 70 * i)
      const pinned = site ? frame.move(ms, 1250, 1550) : frame.move(ms, 250, 650)
      away(tag)
      away(lead)
      away(site?.star)
      label.style.opacity = opacityOf(1 - frame.move(u, 0, 0.4))
      ring.style.opacity = opacityOf(frame.move(u, 0.45, 0.9))
      const at = `${fx(lerp(sx, 120 + 67.7 * i, u))} ${fx(lerp(sy, 551, u))}`
      mark.setAttribute('transform', `translate(${at}) scale(${lerp(0.5, 1, u).toFixed(3)})`)
      mark.style.opacity = opacityOf(pinned)
      flown.setAttribute('transform', `translate(${at})`)
      flown.style.opacity = opacityOf(1 - pinned)
    }
  })
  const arrived = [...to.querySelectorAll('[data-cover]')]
  const zoom = zoomed(pins)
  return ms => {
    const f = frame.move(ms, 300, 2150)
    away(shore)
    for (const part of arrived) away(part, ms < 2250)
    map.setAttribute('transform', zoom(f))
    clip.setAttribute('x', fx(lerp(0, LOCATOR.x, f)))
    clip.setAttribute('y', fx(lerp(0, LOCATOR.y, f)))
    clip.setAttribute('width', fx(lerp(schemas.W, LOCATOR.width, f)))
    clip.setAttribute('height', fx(lerp(schemas.H, LOCATOR.height, f)))
    card.style.opacity = opacityOf(frame.move(f, 0.3, 0.75))
    inset.style.opacity = opacityOf(frame.move(f, 0.55, 0.95))
    const u = frame.move(ms, 250, 2100)
    away(source)
    count.setAttribute('x', fx(lerp(figure.cx, 147, u)))
    count.setAttribute('y', fx(lerp(figure.cy, 357, u)))
    count.setAttribute('font-size', fx(size * (150 / size) ** u))
    count.style.fill = `color-mix(in srgb, ${frame.INK} ${fx(100 * u)}%, ${look.fill})`
    cover.style.opacity = opacityOf(frame.move(ms, 0, 150))
    for (const paint of marks) paint(ms)
  }
}

/**
 * A mask that fades a sea's west and east ends as the casebook's, and a
 * setter of the sea's span and of how far its ends have softened.
 */
function shored(layer: Element): { seen: string; span: (west: number, east: number, soft: number) => void } {
  const whole = { height: schemas.H + 400, width: schemas.W + 400, x: -200, y: -200 }
  const id = uid('soft')
  const fade = ramp(
    'linearGradient',
    { id: `${id}-fade`, y1: 0, y2: 0 },
    SHORE.map(([offset, opacity]) => [offset, opacity, 'tk-white-stop'] as const),
    layer
  )
  const mask = node('mask', { ...whole, id, maskUnits: 'userSpaceOnUse' }, layer)
  node('rect', { ...whole, fill: `url(#${fade.id})` }, mask)
  return {
    seen: `url(#${id})`,
    span(west, east, soft) {
      fade.setAttribute('x1', fx(west))
      fade.setAttribute('x2', fx(east))
      for (const [i, stop] of [...fade.children].entries()) {
        const [offset, opacity] = SHORE[i]!
        stop.setAttribute('offset', lerp(i < 2 ? 0 : 1, offset, soft).toFixed(4))
        stop.setAttribute('stop-opacity', lerp(1, opacity, soft).toFixed(4))
      }
    }
  }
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
 * How long past its sound an ease over `span` ms runs, so that a move of
 * `travel` units is seen to end on the sound, within `slack` units.
 */
function late(span: number, travel: number, slack = 0.5): number {
  return span * Math.cbrt(slack / 4 / Math.max(travel, slack))
}

/**
 * The monotone cubic through `knots` of time and height, flat at both ends
 * (Fritsch and Carlson), so its speed never jumps.
 */
function monotone(knots: readonly (readonly [number, number])[]): (ms: number) => number {
  const slopes = knots.map(([at, y], i) => {
    const before = knots[i - 1]
    const after = knots[i + 1]
    if (!before || !after) return 0
    const [h0, h1] = [at - before[0], after[0] - at]
    const [a, b] = [(y - before[1]) / h0, (after[1] - y) / h1]
    return a * b <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b)
  })
  return ms => {
    const next = knots.findIndex(([at]) => at > ms)
    if (next === 0) return knots[0]![1]
    if (next < 0) return knots.at(-1)![1]
    const [[t0, y0], [t1, y1]] = [knots[next - 1]!, knots[next]!]
    const h = t1 - t0
    const s = (ms - t0) / h
    return (
      (2 * s ** 3 - 3 * s ** 2 + 1) * y0 +
      (s ** 3 - 2 * s ** 2 + s) * h * slopes[next - 1]! +
      (3 * s ** 2 - 2 * s ** 3) * y1 +
      (s ** 3 - s ** 2) * h * slopes[next]!
    )
  }
}

/**
 * The sea under the staff draws west into a column on the ledger's footing,
 * then climbs it, a step for each landing sound. Its three still lines, cut
 * into pieces, become the ledger's dividers from the floor up.
 */
export function bar({ from, layer }: Reading): Moment {
  const water = waterOf(from)
  const full = 'light-dark(var(--tm-toronto), var(--tm-toronto-mid))'
  const { bar: top, cell, left, width } = ledger.LAY
  const { bed, left: west, right: east, water: shore } = SCENE
  const swell = from.querySelector('.tk-cb-pen')!.parentElement
  const foot = top + COUNT * cell
  const cut = uid('tide')
  const clip = node('rect', {}, node('clipPath', { clipPathUnits: 'userSpaceOnUse', id: cut }, layer))
  const ends = shored(layer)
  const body = node('g', { 'clip-path': `url(#${cut})`, mask: ends.seen }, layer)
  const sea = node('path', {}, body)
  const edge = node('path', { fill: 'none', 'stroke-width': 4 }, body)
  const pool = foot - 46
  const wide = east - west
  const center = west + wide / 2
  const column = left + width / 2
  const drop = bed - shore + 4
  const centered = 1035 + late(775, center - column)
  const narrowed = 1035 + late(775, (wide - width + Math.abs(drop - 46)) / 2, (0.005 * (wide + drop)) / 2)
  const levelAt = monotone([
    [1035, pool],
    ...LAND.slice(1, -1).map((at, i) => [at, foot - 3 * (i + 2) * cell - 4] as const),
    [2211, top]
  ])
  const rules = Array.from({ length: COUNT - 1 }, (_, i) => {
    const line = i % 3
    const [depth, ink] = SWELLS[line]!
    const pieces = Math.ceil((COUNT - 1 - line) / 3)
    const nth = Math.floor(i / 3)
    const points = Array.from({ length: 16 }, (_, n) => {
      const x = west + (wide * (nth + n / 15)) / pieces
      return { x, y: shore + depth + 2.5 * Math.sin((x * Math.PI) / 40) }
    })
    const heights = points.map(({ y }) => y)
    const mx = west + (wide * (nth + 0.5)) / pieces
    const my = heights.reduce((sum, y) => sum + y, 0) / heights.length
    const colX = left + ((mx - west) * width) / wide
    const [w0, h0] = [wide / pieces, Math.max(...heights) - Math.min(...heights)]
    const under = 12 * (line + 1)
    const y = foot - (i + 1) * cell
    const at = LAND[nth]!
    return {
      colX,
      gathered: 1035 + late(775, Math.hypot(mx - colX, my - pool - under)),
      ink,
      land: at + late(170, Math.hypot(colX - column, levelAt(at) + under - y)),
      mx,
      my,
      open: OPENS[i],
      points,
      rule: node('path', { fill: 'none' }, body),
      shrunk: 1035 + late(775, (w0 - (w0 * width) / wide + h0) / 2, (0.005 * (w0 + h0)) / 2),
      turn: TURNS[line]![Math.min(3, Math.floor((nth * 4) / pieces))]!,
      under,
      y
    }
  })
  return (ms, next, last) => {
    const p = frame.move(ms, 260, 1035)
    const amplitude = 6 * (1 - frame.move(ms, 1500, 2061))
    const half = lerp(wide / 2, width / 2, frame.move(ms, 260, narrowed))
    const x = lerp(center, column, frame.move(ms, 260, centered)) - half
    const base = lerp(bed, foot, p)
    const level = levelAt(ms)
    const deep = clamp((pool - level) / (pool - top))
    let surface = ''
    for (let i = 0; i <= 192; i++) {
      const s = i / 192
      const still = shore + 4 * Math.sin(((west + wide * s) * Math.PI) / 40)
      const y = lerp(still, level + amplitude * Math.sin(3 * Math.PI * s + ms / 140), p)
      surface += `${i ? 'L' : 'M'}${fx(x + 2 * half * s)} ${fx(y)}`
    }
    away(swell)
    const [cx0, cy0] = [lerp(-200, left, p), lerp(-200, top - 2 * amplitude, p)]
    clip.setAttribute('x', fx(cx0))
    clip.setAttribute('y', fx(cy0))
    clip.setAttribute('width', fx(lerp(schemas.W + 200, left + width, p) - cx0))
    clip.setAttribute('height', fx(lerp(schemas.H + 200, foot, p) - cy0))
    clip.setAttribute('rx', fx(6 * p))
    ends.span(x, x + 2 * half, 1 - p)
    sea.setAttribute('d', `${surface}L${fx(x + 2 * half)} ${fx(base)}H${fx(x)}Z`)
    sea.style.fill = `color-mix(in srgb, ${full} ${fx(100 * deep)}%, ${water.body})`
    edge.setAttribute('d', surface)
    edge.style.stroke = `color-mix(in srgb, ${full} ${fx(100 * frame.move(ms, 2061, 2141))}%, ${water.ink})`
    for (const piece of rules) {
      const turned = frame.move(ms, piece.turn - 15, piece.turn + 3)
      const up = frame.move(ms, piece.land - 170, piece.land)
      const open = piece.open === undefined ? 1 : lerp(0.3, 1, frame.move(ms, piece.open - 44, piece.open + 6))
      const gather = frame.move(ms, 260, piece.gathered)
      const shrink = frame.move(ms, 260, piece.shrunk)
      const ox = lerp(piece.mx, piece.colX, gather)
      const oy = lerp(piece.my, level + piece.under, gather)
      let d = ''
      for (const [n, point] of piece.points.entries()) {
        const cx = ox + (point.x - piece.mx) * lerp(1, width / wide, shrink)
        const cy = oy + (point.y - piece.my) * (1 - shrink)
        const tx = left + width * (0.5 + open * (n / 15 - 0.5))
        d += `${n ? 'L' : 'M'}${fx(lerp(cx, tx, up))} ${fx(lerp(cy, piece.y, up))}`
      }
      piece.rule.setAttribute('d', d)
      piece.rule.style.stroke = `color-mix(in srgb, ${frame.PAPER} ${fx(100 * turned)}%, ${water.ink})`
      piece.rule.style.opacity = opacityOf(lerp(piece.ink, 1, turned))
      piece.rule.style.strokeWidth = fx(lerp(2, 1.5, up))
    }
    const sink = frame.move(ms, 0, 650)
    const rise = frame.move(ms, 1350, 2400)
    last.style.opacity = opacityOf(1 - sink)
    last.style.transform = `translateY(${fx(3 * sink)}%)`
    next.style.opacity = opacityOf(rise)
    next.style.transform = rise < 1 ? `translateY(${(1.2 * (1 - rise)).toFixed(2)}%)` : ''
  }
}

/**
 * The three pictures rise in order. Their destination heights keep the
 * ledger's shares of 4, 16 and 7, with the held results at the foot.
 */
export function stack({ layer }: Reading): Moment {
  const { cols, grow, picture } = ledger.FOLD
  let bottom = BASE
  const bars = ledger.ROWS.map(({ hue, n }, i) => {
    const end = bottom
    const height = (BIG.h * n) / COUNT
    const hueOf = hue === 'apricot' ? frame.APRICOT : frame.BLUE
    const box = node('rect', { fill: hueOf, rx: 3 }, layer)
    const [go, land] = COLUMNS[i]!
    bottom -= height
    return (ms: number): void => {
      const f = frame.move(ms, go, land)
      const x = lerp(cols[i]!, BIG.x, f)
      const top = lerp(picture, end - height, f) - Math.sin(Math.PI * f) * 80
      const width = lerp((ledger.COL.x1 - ledger.COL.x0) * grow, BIG.w, f)
      const h = lerp(40, height, f)
      block(box, x, top, width, top + h)
      box.style.opacity = opacityOf(frame.move(ms, go - 220, go))
      box.style.fill = `color-mix(in srgb, ${hueOf}, ${frame.BLUE} ${fx(100 * f)}%)`
    }
  })
  return (ms, next, last) => {
    last.style.opacity = opacityOf(1 - frame.move(ms, 0, 700))
    next.style.opacity = opacityOf(frame.move(ms, 1409, 1858))
    layer.style.opacity = opacityOf(1 - frame.move(ms, 1900, 2200))
    for (const paint of bars) paint(ms)
  }
}

/**
 * Four decimeter marks climb the staff on four mallets. The printed number
 * and the chart underneath the pins travel with the casebook's locator.
 */
export function staff(parts: Reading): Moment {
  const { from, layer, outgoing, to } = parts
  const sea0 = waterOf(to)
  const [up, across] = [...from.querySelectorAll('rect.tk-tg-band')]
    .map(el => Object.assign(frame.bounds(el, outgoing), { el }))
    .toSorted((a, b) => b.h - a.h)
  const {
    bed,
    board: [left, right],
    top,
    water
  } = SCENE
  const low = { bottom: across!.y + across!.h, east: across!.x + across!.w, top: across!.y, west: across!.x }
  const fills = [up!, across!].map(({ el }) => getComputedStyle(el).fill)
  const risen = spring(0.55, 250, 1550, 0.008)
  const spread = spring(0.75, 200, 1300, 0.0075)
  const lean = 12 / Math.max(1e-6, ...Array.from({ length: 2400 }, (_, ms) => Math.abs(spread(ms)[1])))
  const toward = Math.sign(SCENE.left + SCENE.right - low.west - low.east) || 1
  const shore = shored(layer)
  const body = node('g', { mask: shore.seen }, layer)
  const sea = node('path', {}, body)
  const swells = SWELLS.map(([depth, ink]) => ({
    depth,
    ink,
    line: node('path', { fill: 'none', stroke: sea0.ink, 'stroke-width': 2 }, body)
  }))
  const edge = node('path', { fill: 'none' }, body)
  const board = node('rect', { stroke: frame.INK, 'stroke-width': 1.5 }, layer)
  const marks = MALLETS.map((at, i) => ({ at, rung: 3 * i + 1, tick: node('rect', { fill: frame.INK }, layer) }))
  const scale = node('g', { fill: frame.INK }, layer)
  const numeral = [...to.querySelectorAll('text')].find(text => text.textContent === '13')
  const face = numeral && getComputedStyle(numeral)
  for (let n = 1; n <= 13; n++) {
    const y = bed + 7 - SCENE.cm * 10 * n
    node('path', { d: `M${left + 8} ${fx(y - 7)}v14m0-13h26m-26 6h26m-26 6h26`, stroke: frame.INK, 'stroke-width': 3 }, scale)
    const text = node('text', { x: left + 75, y, 'dominant-baseline': 'central', 'text-anchor': 'end', text: `${n}` }, scale)
    text.style.fontFamily = face?.fontFamily ?? ''
    text.style.fontSize = face?.fontSize ?? ''
    text.style.fontWeight = face?.fontWeight ?? ''
  }
  const inset = locator(parts)
  return (ms, next, last) => {
    const f = frame.move(ms, 150, 1350)
    const x = lerp(up!.x, left, f)
    const y = lerp(up!.y, top, f) - 40 * Math.sin(Math.PI * f)
    const w = lerp(up!.w, right - left, f)
    const base = lerp(up!.y + up!.h, bed, f)
    const [rose] = risen(ms)
    const [wider, speed] = spread(ms)
    const west = lerp(low.west, SCENE.left, wider)
    const east = lerp(low.east, SCENE.right, wider)
    const bottom = lerp(low.bottom, bed, wider)
    const mean = lerp(low.top, water, rose)
    const amplitude = 4 * frame.move(ms, 250, 750) + 5 * swing((ms - 300) / 1500)
    const cup = 5 * swing((ms - 250) / 1500)
    const surface = (depth: number, height: number): string => {
      let d = ''
      for (let i = 0; i <= 192; i++) {
        const at = lerp(west, east, i / 192)
        const tilt = (lean * speed * toward * (at - (west + east) / 2)) / Math.max(1, (east - west) / 2)
        const ends = cup * (Math.exp((west - at) / 28) + Math.exp((at - east) / 28))
        const sine = height * Math.sin((at * Math.PI) / 40)
        d += `${i ? 'L' : 'M'}${fx(at)} ${fx(Math.min(bottom - 1, mean + depth + sine + tilt - ends))}`
      }
      return d
    }
    const crested = surface(0, amplitude)
    const lined = frame.move(ms, 250, 750)
    const swelled = frame.move(ms, 1700, 2250)
    const struck = ms < 1880 ? frame.move(ms, 1740, 1880) : 1 - frame.move(ms, 1880, 2140)
    shore.span(west, east, frame.move(ms, 250, 700))
    sea.setAttribute('d', `${crested}L${fx(east)} ${fx(bottom)}H${fx(west)}Z`)
    sea.style.fill = `color-mix(in srgb, ${sea0.body} ${fx(100 * frame.move(ms, 120, 500))}%, ${fills[1]})`
    for (const { depth, ink, line } of swells) {
      line.setAttribute('d', surface(depth, 2.5))
      line.style.opacity = opacityOf(ink * swelled)
    }
    edge.setAttribute('d', crested)
    edge.style.stroke = `color-mix(in srgb, ${sea0.ink} ${fx(100 * lined)}%, ${frame.BLUE})`
    edge.style.strokeWidth = fx(lerp(1.5, 4, lined) + 2.5 * struck)
    edge.style.opacity = opacityOf(lined)
    inset(ms)
    away(up!.el)
    away(across!.el)
    block(board, x, y, w, Math.min(base, bottom))
    board.style.fill = `color-mix(in srgb, ${frame.PAPER} ${fx(100 * f)}%, ${fills[0]})`
    board.style.strokeOpacity = opacityOf(f)
    for (const { at, rung, tick } of marks) {
      const line = base + 7 * f - SCENE.cm * 10 * rung
      const pop = frame.move(ms, at - 110, at) * (1.35 - 0.35 * frame.move(ms, at, at + 220))
      block(tick, x, line - 2, w * 0.45 * pop, line + 2)
      tick.style.opacity = opacityOf(1 - swelled)
    }
    scale.style.opacity = opacityOf(swelled)
    last.style.opacity = opacityOf(1 - frame.move(ms, 80, 730))
    next.style.opacity = opacityOf(frame.move(ms, 1300, 2200))
    layer.style.opacity = opacityOf(1 - frame.move(ms, 2200, 2400))
  }
}
