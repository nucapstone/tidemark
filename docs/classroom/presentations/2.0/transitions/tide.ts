/**
 * The chart's two bands turn into the casebook's tide staff and water. The
 * sea then fills the ledger of 27, whose three verdicts settle on Port Clyde.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'

import { down, opacityOf } from '../../stage/svg.ts'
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
 * The three water lines fan out into the ledger's dividers in groups of
 * three, with two left for the last strike.
 */
export function bar({ from, layer }: Reading): Moment {
  const water = waterOf(from)
  const full = 'light-dark(var(--tm-toronto), var(--tm-toronto-mid))'
  const { bar: top, cell, left, width } = ledger.LAY
  const foot = top + COUNT * cell
  const sea = node('path', {}, layer)
  const edge = node('path', { fill: 'none', 'stroke-width': 4 }, layer)
  const lines = Array.from({ length: COUNT - 1 }, (_, i) => ({
    at: LAND[Math.floor(i / 3)]!,
    rule: node('path', { fill: 'none', stroke: frame.PAPER, 'stroke-width': 1.5 }, layer),
    echo: i < 3,
    start: [30, 62, 96][i % 3]!,
    y: (i + 1) * cell
  }))
  return (ms, next, last) => {
    const pinch = frame.move(ms, 260, 1035)
    const rise = frame.move(ms, 900, 2100)
    const deep = frame.move(ms, 800, 1600)
    const x = lerp(SCENE.left, left, pinch)
    const span = lerp(SCENE.right - SCENE.left, width, pinch)
    const base = lerp(SCENE.bed, foot, pinch)
    const level = lerp(lerp(SCENE.water, foot - 108, pinch), top, rise)
    const wave = 1 - frame.move(ms, 1500, 2061)
    const surface = crest(x, level, span, 4 * wave)
    sea.setAttribute('d', `${surface}V${fx(base)}H${fx(x)}Z`)
    sea.style.fill = `color-mix(in srgb, ${full} ${fx(100 * deep)}%, ${water.body})`
    edge.setAttribute('d', surface)
    edge.style.stroke = `color-mix(in srgb, ${full} ${fx(100 * deep)}%, ${water.ink})`
    for (const { at, echo, rule, start, y } of lines) {
      const f = frame.move(ms, at - 320, at)
      const h = lerp(start, ((base - level) * y) / (COUNT * cell), f)
      rule.setAttribute('d', crest(x, level + h, span, echo ? 2.5 * (1 - f) : 0))
      rule.style.opacity = opacityOf(lerp(echo ? 0.25 : 0, 1, f))
    }
    last.style.opacity = opacityOf(1 - frame.move(ms, 0, 650))
    last.style.transform = `translateY(${down(110 * frame.move(ms, 0, 650))})`
    next.style.opacity = opacityOf(frame.move(ms, 1050, 2150))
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
