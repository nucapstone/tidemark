/**
 * The chart's two bands turn into the casebook's tide staff and water. The
 * sea then fills the ledger of 27, whose three verdicts settle on Port Clyde.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'

import * as schemas from '../../stage/schemas.ts'
import { down, opacityOf, ramp, uid } from '../../stage/svg.ts'
import { away, type Reading } from '../../transition/take.ts'
import type { Moment } from '../../transition/transition.ts'
import { LOCATOR, SCENE } from '../slides/casebook-data.ts'
import { fx } from '../slides/motion.ts'
import { BASE, BIG } from '../slides/next-data.ts'
import * as ledger from '../slides/tried-data.ts'
import * as frame from './frame.ts'

const COLUMNS = [
  [439, 842],
  [609, 1087],
  [859, 1342]
] as const
const COUNT = ledger.ROWS.reduce((sum, row) => sum + row.n, 0)
const LAND = [1035, 1100, 1186, 1301, 1366, 1440, 1525, 1606, 1856]
const MALLETS = [430, 710, 990, 1270]
/** The dividers that land short, by place from the floor, and the sound that opens each. */
const OPENS: Partial<Record<number, number>> = {
  2: 1070, 5: 1136, 11: 1350, 14: 1421, 19: 1570, 20: 1541, 23: 1651, 25: 1891
}
/** The stops that fade the casebook sea's west and east edges, as offsets and opacities. */
const SHORE = [[0, 0], [0.09, 1], [0.9, 1], [1, 0]] as const
/** The casebook sea's still lines, each its depth under the surface and its opacity. */
const SWELLS = [[30, 0.35], [62, 0.22], [96, 0.14]] as const
/** The sounds that turn each still line to the page's color, west to east. */
const TURNS = [[145, 165, 185, 210], [346, 365, 381, 416], [435, 481, 515, 545]] as const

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
 * One crest and its echo lines, sampled at five stage units across the sea.
 * The water flattens as the staff gives way to the ledger.
 */
function crest(x: number, y: number, width: number, amplitude: number): string {
  if (amplitude === 0) return `M${fx(x)} ${fx(y)}h${fx(width)}`
  let d = ''
  for (let i = 0; i <= 192; i++) {
    const at = x + (width * i) / 192
    d += `${i ? 'L' : 'M'}${fx(at)} ${fx(y + amplitude * Math.sin((at * Math.PI) / 40))}`
  }
  return d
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
 * The four misses leave their labels on the map and arrive as pins on the
 * casebook tile. The plate keeps the definitions on its original slide.
 */
function locator({ from, layer, outgoing, to }: Reading): (ms: number) => void {
  const place = from.querySelector('.tk-ys-coast')!
  const chart = frame.bounds(place.querySelector('.tk-sea')!, outgoing)
  const cover = node('g', {}, layer)
  const map = node('g', {}, cover)
  map.append(place.querySelector(':scope > g')!.cloneNode(true))
  const figure = getComputedStyle(from.querySelector('.tk-is-apricot')!).fill
  const count = node('text', { fill: figure, 'font-size': 90, text: '4' }, cover)
  const pins = [...to.querySelector('rect.tk-card')!.parentElement!.querySelectorAll('circle[r="4"]')]
  const cards = [...from.querySelectorAll('.tk-tg-chip')]
  const marks = cards.map((card, i) => {
    const start = frame.bounds(card, outgoing)
    const pin = pins[[3, 0, 1, 2][i]!]!
    const x = Number(pin.getAttribute('cx'))
    const y = Number(pin.getAttribute('cy'))
    const ball = node('circle', { fill: getComputedStyle(pin).fill, stroke: frame.PAPER, 'stroke-width': 2 }, cover)
    return (ms: number): void => {
      const u = frame.move(ms, 400 + 70 * i, 1480 + 70 * i)
      frame.dot(ball, lerp(start.cx, x, u), lerp(start.cy, y, u) - 40 * Math.sin(Math.PI * u), 7)
    }
  })
  return ms => {
    const f = frame.move(ms, 300, 1680)
    const kx = lerp(1, LOCATOR.width / chart.w, f)
    const ky = lerp(1, LOCATOR.height / chart.h, f)
    const x = lerp(chart.x, LOCATOR.x, f) - chart.x * kx
    const y = lerp(chart.y, LOCATOR.y, f) - chart.y * ky
    const u = frame.move(ms, 250, 1440)
    map.setAttribute('transform', `translate(${fx(x)} ${fx(y)}) scale(${kx} ${ky})`)
    count.setAttribute('x', fx(lerp(900, 76, u)))
    count.setAttribute('y', fx(lerp(275, 382, u) - 150 * Math.sin(Math.PI * u)))
    count.setAttribute('font-size', fx(lerp(90, 140, u)))
    cover.style.opacity = opacityOf(frame.move(ms, 100, 360) * (1 - frame.move(ms, 1700, 2250)))
    for (const paint of marks) paint(ms)
  }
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
  const whole = { height: schemas.H + 400, width: schemas.W + 400, x: -200, y: -200 }
  const [cut, soft] = [uid('tide'), uid('soft')]
  const clip = node('rect', {}, node('clipPath', { clipPathUnits: 'userSpaceOnUse', id: cut }, layer))
  const fade = ramp(
    'linearGradient',
    { id: `${soft}-fade`, y1: 0, y2: 0 },
    SHORE.map(([offset, opacity]) => [offset, opacity, 'tk-white-stop'] as const),
    layer
  )
  const mask = node('mask', { ...whole, id: soft, maskUnits: 'userSpaceOnUse' }, layer)
  node('rect', { ...whole, fill: `url(#${fade.id})` }, mask)
  const body = node('g', { 'clip-path': `url(#${cut})`, mask: `url(#${soft})` }, layer)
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
    fade.setAttribute('x1', fx(x))
    fade.setAttribute('x2', fx(x + 2 * half))
    for (const [i, stop] of [...fade.children].entries()) {
      stop.setAttribute('offset', String(lerp(SHORE[i]![0], i < 2 ? 0 : 1, p)))
    }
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
  const inset = locator(parts)
  const [up, across] = [...from.querySelectorAll('rect.tk-tg-band')]
    .map(el => Object.assign(frame.bounds(el, outgoing), { el }))
    .toSorted((a, b) => b.h - a.h)
  const {
    bed,
    board: [left, right],
    top,
    water
  } = SCENE
  const board = node('rect', { fill: frame.PAPER, stroke: frame.INK, 'stroke-width': 2 }, layer)
  const marks = MALLETS.map(at => ({ at, tick: node('rect', { fill: frame.INK }, layer) }))
  const sea = node('path', { fill: sea0.body }, layer)
  const edge = node('path', { fill: 'none', stroke: sea0.ink }, layer)
  return (ms, next, last) => {
    const f = frame.move(ms, 150, 1350)
    const x = lerp(up!.x, left, f)
    const y = lerp(up!.y, top, f) - 40 * Math.sin(Math.PI * f)
    const w = lerp(up!.w, right - left, f)
    const base = lerp(up!.y + up!.h, bed, f)
    const tide = frame.move(ms, 250, 1540)
    const start = lerp(across!.x, SCENE.left, tide)
    const span = lerp(across!.w, SCENE.right - SCENE.left, tide)
    const level = lerp(across!.y, water, tide)
    const bottom = lerp(across!.y + across!.h, bed, tide)
    const d = crest(start, level, span, 4 * tide)
    inset(ms)
    away(up!.el)
    away(across!.el)
    block(board, x, y, w, base)
    marks.forEach(({ at, tick }, i) => {
      const line = base - (i + 1) * SCENE.cm * 10
      const pop = frame.move(ms, at - 110, at) * (1.35 - 0.35 * frame.move(ms, at, at + 220))
      block(tick, x, line - 2, w * 0.45 * pop, line + 2)
    })
    sea.setAttribute('d', `${d}V${fx(bottom)}H${fx(start)}Z`)
    edge.setAttribute('d', d)
    edge.setAttribute('stroke-width', fx(4 + 2.5 * clamp(1 - Math.abs(ms - 1880) / 200)))
    last.style.opacity = opacityOf(1 - frame.move(ms, 150, 750))
    next.style.opacity = opacityOf(frame.move(ms, 1350, 2250))
    layer.style.opacity = opacityOf(1 - frame.move(ms, 2100, 2400))
  }
}
