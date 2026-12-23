/**
 * Slide 7's second widget: the datum chain as a ledger of the equation, one
 * glyph and sign a row, which the h hops down. Under the lens laid flat, each
 * datum splits off the one above as a disc on a plumb line from the gauge,
 * level with its row and named; then the gauge's water and the residual
 * between it and the last datum.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { glide, LENS } from './residual-lens.ts'
import { drawn, fx, popped, rise, scaled, show } from './motion.ts'
import { CARD, HEAD, LEFT, fade, pen, row } from './residual-ink.ts'
import { RECORDING, SAID } from './residual-said.ts'
import { EASE, run } from './timeline.ts'

/**
 * A glyph's width, where it stands, and the signs between the rows.
 */
const GLYPH = { left: 968, width: 280 } as const
const MIDDLE = GLYPH.left + GLYPH.width / 2
const SIGN = GLYPH.left - 52
const SIGNS = ['', '+', '−', '+', '=', '−', '='] as const
const NAMES = ['WGS 84', 'NAD83(2011)', 'GEOID18', 'EPOCH 2010.0', 'NAVD 88'] as const
const SCROLL = 128

/**
 * Where the residual's row stands in the record's frame on the tape, which the
 * first pass's dot flies from.
 */
export const FLIGHT: readonly [number, number] = [MIDDLE, row(6) - SCROLL - CARD.height]
const DISC = { rx: 96, ry: 13 } as const

/**
 * A swell of `n` waves across a glyph, amplitude `a`, as one smooth path.
 */
function swell(n: number, a: number): string {
  let d = 'M0 0'
  for (let x = 4; x <= GLYPH.width; x += 4) d += `L${x} ${fx(-a * Math.sin((2 * Math.PI * n * x) / GLYPH.width))}`
  return d
}

/**
 * A disc seen nearly edge on, centered on the lens at height `y`, its rim
 * wavering by `wave` as the geoid does.
 */
function disc(y: number, wave = 0, rx: number = DISC.rx, ry: number = DISC.ry): string {
  let d = ''
  for (let i = 0; i <= 72; i++) {
    const a = (2 * Math.PI * i) / 72
    d += `${i ? 'L' : 'M'}${fx(LENS.cx + rx * Math.cos(a))} ${fx(y + ry * Math.sin(a) + wave * Math.sin(5 * a))}`
  }
  return `${d}Z`
}

const STOPS = [SAID.ellipsoid, SAID.north, SAID.geoid, SAID.land, SAID.thats] as const
const BEAT5 = RECORDING.starts[4]!
/**
 * When the ledger and the h begin to fade, as the tape starts for the record.
 */
const LEAVE = BEAT5 - 0.98
const WATER = row(5)

/**
 * How far the tape's rows have scrolled up at `now`, and how far the first
 * levels have given way to the gauge's water.
 */
const scrolled = (now: number): number => SCROLL * run(now, SAID.gauges - 0.9, 0.8, EASE.inOut)
const gone = (now: number): number => run(now, SAID.gauges - 0.9, 0.5)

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
  let hatch = ''
  for (let x = 12; x < GLYPH.width; x += 18) hatch += `M${x} 2l-10 12`
  ink(3, `M0 0H${GLYPH.width}`)
  ink(3, hatch, 'tk-rs-quiet-s tk-rs-fine')
  const bounce = ink(3, `M${GLYPH.width - 22} -4V-30M${GLYPH.width - 30} -22l8 -8 8 8`)
  ink(4, `M0 0H${GLYPH.width}`, 'tk-rs-ink-s')
  const mark = sc.g({}, rows[4]!.glyph)
  sc.el('circle', { class: 'tk-rs-bench', cx: GLYPH.width - 22, r: 10 }, mark)
  pen(sc, `M${GLYPH.width - 29} 0h14M${GLYPH.width - 22} -7v14`, 'tk-rs-ink-s tk-rs-thin', mark)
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
  const away = gone(now)
  show(part.stair, 1 - run(now, LEAVE, 0.6) - (now < STOPS[0] - 1.3 ? 1 : 0))
  rise(part.title, run(now, STOPS[0] - 0.92, 0.5), 8)
  part.rows.forEach(({ group }, k) => {
    if (k < 5) {
      const told = now >= STOPS[k]! - 0.3
      group.setAttribute('opacity', (told ? (k < 3 ? 1 - away : k === 3 ? 1 - 0.6 * away : 1) : 0).toFixed(2))
      part.strokes[k]!.forEach((stroke, j) => drawn(stroke, run(now, STOPS[k]! - 0.3 + 0.12 * j, 0.65)))
      const sign = part.signs[k]
      if (sign) popped(sign, run(now, STOPS[k]! - 0.3, 0.5, EASE.spring), 0.4, SIGN, row(k))
    } else if (k === 5) fade(group, run(now, SAID.gauges - 0.2, 0.5), 10)
    else rise(group, run(now, SAID.residual - 0.1, 0.5), 10)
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
  popped(part.mark, run(now, STOPS[4] + 0.2, 0.5, EASE.spring), 0.2, GLYPH.width - 22, 0)
  drawn(part.wave, run(now, SAID.gauges - 0.35, 0.7))
  scaled(part.wet, 1, run(now, SAID.gauges + 0.1, 0.5, EASE.out), 0, 0)
  drawn(part.gap, run(now, SAID.residual - 0.2, 0.5))
}

/**
 * The datums as discs under the lens, each level with its ledger row and
 * named, the gauge's pool, and the gap between the last datum and the water.
 */
function surface(sc: Scene) {
  const surf = sc.g({})
  const levels = NAMES.map((words, k) => {
    const group = sc.g({}, surf)
    if (k === 3) sc.el('path', { class: 'tk-rs-land', d: disc(row(3)) }, group)
    pen(
      sc,
      disc(row(k), k === 2 ? 5 : 0),
      `tk-rs-disc ${k === 1 ? 'tk-rs-quiet-s' : 'tk-rs-ink-s'}${k === 4 ? ' tk-rs-thick' : ''}`,
      group
    )
    return { group, name: sc.text(LENS.cx + DISC.rx + 18, row(k) + 8, words, 'tk-label-ink', {}, group) }
  })
  const bench = sc.el('circle', { class: 'tk-rs-bench', cx: LENS.cx + DISC.rx, cy: row(4), r: 8 }, levels[4]!.group)
  const pool = sc.g({}, surf)
  sc.el('path', { class: 'tk-rs-pool', d: disc(WATER, 0, 124, 16) }, pool)
  sc.text(LENS.cx + 124 + 18, WATER + 8, 'GAUGE', 'tk-label tk-is-celadon', {}, pool)
  const gapLine = pen(sc, `M${LENS.cx} ${row(4)}V${WATER}`, 'tk-rs-toronto-s tk-rs-gap', surf)
  const bead = sc.el('circle', { class: 'tk-rs-bead', cx: LENS.cx, cy: (row(4) + WATER) / 2, r: 9 }, surf)
  return { bead, bench, gapLine, levels, pool, surf }
}

/**
 * The discs at `now`, each coming down from the one above, the pool rising
 * under them, and the gap drawn between the last datum and the water.
 */
function paintSurface(part: ReturnType<typeof surface>, now: number, lift: number): void {
  const away = gone(now)
  part.surf.setAttribute('transform', `translate(0 ${fx(-scrolled(now))})`)
  show(part.surf, 1 - run(now, BEAT5 - 1.3, 0.6))
  part.levels.forEach(({ group, name }, k) => {
    const came = run(now, STOPS[k]! - 0.4, 0.9, EASE.out)
    const base = came * (1 - (k < 4 ? 0.55 * run(now, STOPS[k + 1]! - 0.3, 0.4) : 0))
    const target = k < 3 ? 0 : k === 3 ? 0.4 : base
    group.setAttribute('opacity', (base + (target - base) * away).toFixed(2))
    group.setAttribute('transform', `translate(0 ${fx(((k ? row(k - 1) : lift) - row(k)) * (1 - came))})`)
    rise(name, run(now, STOPS[k]! + 0.35, 0.5), 8)
  })
  popped(part.bench, run(now, STOPS[4] + 0.2, 0.5, EASE.spring), 0.2, LENS.cx + DISC.rx, row(4))
  const filled = run(now, SAID.gauges - 0.35, 0.9)
  part.pool.setAttribute('opacity', filled.toFixed(2))
  part.pool.setAttribute('transform', `translate(0 ${fx(90 * (1 - filled))})`)
  drawn(part.gapLine, run(now, SAID.residual - 0.2, 0.5))
  popped(part.bead, run(now, SAID.residual + 0.2, 0.5, EASE.spring), 0.2, LENS.cx, (row(4) + WATER) / 2)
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
  let [x, y] = from
  let seen = clamp((now - (STOPS[0] - 1.45)) / 0.3)
  const a = run(now, STOPS[0] - 0.5, 0.7, EASE.inOut)
  if (a > 0) {
    x += (MIDDLE - x) * a
    y += (row(0) - 25 + CARD.height - y) * a
    for (let i = 1; i < 5; i++) {
      const q = run(now, STOPS[i]!, 0.6, EASE.inOut)
      y += (row(i) - row(i - 1) + (i === 1 ? 6 : 0)) * q - 34 * Math.sin(Math.PI * q)
    }
  }
  y -= scrolled(now)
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
  const down = run(now, STOPS[0] - 1, 0.8, glide)
  const out = 1 - run(now, BEAT5 - 1.3, 0.6, EASE.inOut)
  const foot = row(4) + 34 + (WATER + 30 - row(4) - 34) * run(now, SAID.gauges - 0.35, 0.8, glide) - scrolled(now)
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
  const discs = surface(sc)
  const hopper = carrier(sc, discs.surf, tape)
  return {
    paint(now: number): void {
      paintLedger(rows, now)
      paintSurface(discs, now, lift)
      paintCarrier(hopper, now, from, LENS.cy + (lift - LENS.cy) * flat(now))
    }
  }
}
