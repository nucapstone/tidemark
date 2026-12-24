/**
 * Slide 7's second widget: the datum chain as a ledger of the equation, one
 * glyph and sign a row, which the h hops down. Under the lens laid flat, each
 * datum splits off the one above as a disc on a plumb line from the gauge,
 * level with its row, as `residual-discs.ts` draws them.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { lift as sprungUp, quadOut, sprung } from './eased.ts'
import { alpha, drawn, fx, popped, scaled, show } from './motion.ts'
import * as under from './residual-discs.ts'
import { CARD, HEAD, LEFT, pen, row } from './residual-ink.ts'
import { glide, LENS } from './residual-lens.ts'
import { SAID } from './residual-said.ts'
import { EASE, run } from './timeline.ts'

/**
 * A glyph's width, where it stands, and the signs between the rows.
 */
const GLYPH = { left: 968, width: 280 } as const
const HATCH = Array.from({ length: Math.ceil((GLYPH.width - 12) / 18) }, (_, i) => `M${12 + 18 * i} 2l-10 12`).join('')
const MIDDLE = GLYPH.left + GLYPH.width / 2
const SIGN = GLYPH.left - 52
const SIGNS = ['', '+', '−', '+', '=', '−', '='] as const

/**
 * Where the residual's row stands in the record's frame on the tape, which the
 * first pass's dot flies from.
 */
export const FLIGHT: readonly [number, number] = [MIDDLE, row(6) - under.SCROLL - CARD.height]

/**
 * A swell of `n` waves across a glyph, amplitude `a`, as one smooth path.
 */
function swell(n: number, a: number): string {
  let d = 'M0 0'
  for (let x = 4; x <= GLYPH.width; x += 4) d += `L${x} ${fx(-a * Math.sin((2 * Math.PI * n * x) / GLYPH.width))}`
  return d
}

/**
 * When the ledger and the h begin to fade, as the tape starts for the record.
 */
const LEAVE = under.BEAT5 - 0.9

/**
 * How far the tape's rows have scrolled up at `now`.
 */
const scrolled = (now: number): number => under.SCROLL * run(now, SAID.gauges - 0.9, 0.8, EASE.inOut)

/**
 * The survey mark on the last datum's glyph, a ringed cross.
 */
function benchmark(sc: Scene, glyph: Element): SVGGElement {
  const mark = sc.g({}, glyph)
  sc.el('circle', { class: 'tk-rs-bench', cx: GLYPH.width - 22, r: 10 }, mark)
  pen(sc, `M${GLYPH.width - 29} 0h14M${GLYPH.width - 22} -7v14`, 'tk-rs-ink-s tk-rs-thin', mark)
  return mark
}

/**
 * The ledger's rows: a glyph and a sign each, the pen strokes the glyphs are
 * drawn with, and the water's and the residual's own marks.
 */
function ledger(sc: Scene, tape: Element) {
  const stair = sc.g({}, sc.g({ transform: `translate(0 ${CARD.height})` }, tape))
  const title = sc.text(LEFT, HEAD, 'THE DATUM CHAIN', 'tk-label-ink', {}, stair)
  const rolls = sc.g({}, stair)
  const rows = SIGNS.map((_, k) => {
    const group = sc.g({}, rolls)
    return { glyph: sc.g({ transform: `translate(${GLYPH.left} ${row(k)})` }, group), group }
  })
  const signs = SIGNS.map((sign, k) =>
    sign
      ? sc.text(
          SIGN,
          row(k) + 12,
          sign,
          `tk-fig-s tk-mid${k === 5 ? ' tk-is-celadon' : k === 6 ? ' tk-is-toronto' : ''}`,
          {},
          rows[k]!.group
        )
      : null
  )
  const strokes: SVGPathElement[][] = SIGNS.map(() => [])
  const ink = (k: number, d: string, cls = 'tk-rs-ink-s tk-rs-light'): SVGPathElement => {
    const stroke = pen(sc, d, cls, rows[k]!.glyph)
    strokes[k]!.push(stroke)
    return stroke
  }
  ink(0, `M0 14Q${GLYPH.width / 2} -26 ${GLYPH.width} 14`)
  const ghost = sc.el(
    'path',
    { class: 'tk-rs-ghost', d: `M10 -30V0H${GLYPH.width - 10}`, transform: 'translate(-12 -8)' },
    rows[1]!.glyph
  )
  const axes = ink(1, `M10 -30V0H${GLYPH.width - 10}m-8 -6l8 6-8 6`)
  ink(2, swell(2, 12))
  ink(3, `M0 0H${GLYPH.width}`)
  ink(3, HATCH, 'tk-rs-quiet-s tk-rs-fine')
  const bounce = ink(3, `M${GLYPH.width - 22} -4V-30M${GLYPH.width - 30} -22l8 -8 8 8`)
  ink(4, `M0 0H${GLYPH.width}`, 'tk-rs-ink-s')
  const mark = benchmark(sc, rows[4]!.glyph)
  const wet = sc.el('rect', { class: 'tk-rs-f-celadon', height: 22, rx: 3, width: GLYPH.width }, rows[5]!.glyph)
  const wave = pen(sc, swell(2, 4), 'tk-rs-celadon-s tk-rs-light', rows[5]!.glyph)
  const gap = pen(
    sc,
    `M${GLYPH.width + 8} ${row(4) - row(6)}h10V${row(5) - row(6)}h-10`,
    'tk-rs-ink-s tk-rs-thin',
    rows[6]!.glyph
  )
  return { axes, bounce, gap, ghost, mark, rolls, rows, signs, stair, strokes, title, wave, wet }
}

/**
 * The ledger at `now`: each row as its datum is told, then the water's and the
 * residual's.
 */
function paintLedger(part: ReturnType<typeof ledger>, now: number): void {
  const away = under.gone(now)
  const { STOPS } = under
  show(part.stair, 1 - run(now, LEAVE, 0.45, quadOut) - (now < STOPS[0] - 1.3 ? 1 : 0))
  sprungUp(part.title, now, STOPS[0] - 0.9, 8)
  part.rows.forEach(({ group }, k) => {
    if (k < 5) {
      const told = now >= STOPS[k]! - 0.3
      group.setAttribute('opacity', (told ? (k < 3 ? 1 - away : k === 3 ? 1 - 0.6 * away : 1) : 0).toFixed(2))
      part.strokes[k]!.forEach((stroke, j) => drawn(stroke, run(now, STOPS[k]! - 0.3 + 0.12 * j, 0.65, glide)))
      const sign = part.signs[k]
      if (sign) popped(sign, sprung(now, STOPS[k]! - 0.3, 0.3, 0.52), 0.4, SIGN, row(k))
    } else sprungUp(group, now, k === 5 ? SAID.gauges - 0.2 : SAID.residual - 0.1, 10)
  })
  part.rolls.setAttribute('transform', `translate(0 ${fx(-scrolled(now))})`)
  show(part.ghost, run(now, STOPS[1] - 0.25, 0.2))
  const slid = 1 - run(now, STOPS[1] + 0.3, 0.7, EASE.inOut)
  part.axes.setAttribute('transform', `translate(${fx(-12 * slid)} ${fx(-8 * slid)})`)
  const bounce = run(now, STOPS[3] + 0.4, 1.1, v => v)
  part.bounce.setAttribute(
    'transform',
    `translate(0 ${fx(bounce > 0 && bounce < 1 ? -6 * Math.abs(Math.sin(2 * Math.PI * bounce)) : 0)})`
  )
  popped(part.mark, sprung(now, STOPS[4] + 0.2, 0.3, 0.52), 0.2, GLYPH.width - 22, 0)
  drawn(part.wave, run(now, SAID.gauges - 0.35, 0.7, glide))
  const filled = run(now, SAID.gauges + 0.1, 0.5, EASE.out)
  scaled(part.wet, 1, filled, 0, 0)
  alpha(part.wet, filled)
  drawn(part.gap, run(now, SAID.residual - 0.2, 0.5, glide))
}

/**
 * The plumb line from the lens, drawn under `surf`, the dot that rides it, and
 * the h that hops from the histogram down the ledger.
 */
function carrier(sc: Scene, surf: Element, tape: Element) {
  const plumb = pen(sc, '', 'tk-rs-ink-s tk-rs-plumb', sc.svg)
  surf.before(plumb)
  const ride = sc.el('circle', { class: 'tk-rs-drop', opacity: 0, r: 8 }, sc.svg)
  const drop = sc.g({ opacity: 0 }, tape)
  sc.el('circle', { class: 'tk-rs-drop', r: 17 }, drop)
  sc.text(0, 8, 'h', 'tk-rs-h tk-mid', {}, drop)
  return { drop, plumb, ride }
}

/**
 * The h's place at `now`, hopping down the datums from `from`, and how much of
 * it shows.
 */
function hop(now: number, from: readonly [number, number]): { seen: number; x: number; y: number; a: number } {
  const { STOPS } = under
  let [x, y] = from
  let seen = clamp((now - (STOPS[0] - 1.3)) / 0.3)
  const a = run(now, STOPS[0] - 0.5, 0.7, glide)
  if (a > 0) {
    x += (MIDDLE - x) * a
    y += (row(0) - 25 + CARD.height - y) * a
    for (let i = 1; i < 5; i++) {
      const q = run(now, STOPS[i]!, 0.6, glide)
      y += (row(i) - row(i - 1) + (i === 1 ? 6 : 0)) * q - 34 * Math.sin(Math.PI * q)
    }
  }
  y -= under.sunk(now)
  if (now > LEAVE) seen = 1 - clamp((now - LEAVE) / 0.43)
  return { a, seen, x, y }
}

/**
 * The carrier at `now`: the plumb line down from the lens at height `top`, and
 * the h with the dot that rides the lens.
 */
function paintCarrier(
  part: ReturnType<typeof carrier>,
  now: number,
  from: readonly [number, number],
  top: number
): void {
  const { BEAT5, STOPS, WATER } = under
  const down = run(now, STOPS[0] - 0.9, 0.7, glide)
  const out = 1 - run(now, BEAT5 - 1.1, 0.6, glide)
  const foot = row(4) + 34 + (WATER + 30 - row(4) - 34) * run(now, SAID.gauges - 0.35, 0.8, glide) - under.sunk(now)
  part.plumb.setAttribute('d', down > 0 && out > 0 ? `M${LENS.cx} ${fx(top)}V${fx(top + (foot - top) * down)}` : '')
  part.plumb.setAttribute('opacity', out.toFixed(2))
  part.plumb.setAttribute('stroke-dasharray', '1')
  const { a, seen, x, y } = hop(now, from)
  part.drop.setAttribute('transform', `translate(${fx(x)} ${fx(y)})`)
  part.drop.setAttribute('opacity', seen.toFixed(2))
  part.ride.setAttribute('transform', `translate(${LENS.cx} ${fx(y - CARD.height)})`)
  part.ride.setAttribute('opacity', (a > 0 ? Math.min(seen, clamp((now - (STOPS[0] - 0.3)) / 0.3)) : 0).toFixed(2))
}

/**
 * The ledger and the discs, with the second each is told at: `STOPS` for the
 * five datums, the gauge's water, and the residual's bracket.
 */
export function chain(
  sc: Scene,
  tape: Element,
  from: readonly [number, number],
  lift: number,
  flat: (now: number) => number
) {
  const rows = ledger(sc, tape)
  const discs = under.surface(sc)
  const hopper = carrier(sc, discs.surf, tape)
  return {
    paint(now: number): void {
      paintLedger(rows, now)
      under.paintSurface(discs, now, lift)
      paintCarrier(hopper, now, from, LENS.cy + (lift - LENS.cy) * flat(now))
    }
  }
}
