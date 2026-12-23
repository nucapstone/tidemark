/**
 * The column slide 6 sets its words in, left of the map: the day the mesh has
 * reached, each gauge by its source, and the record's looks held out of the
 * looks due.
 */
import type { Scene } from '../../beats/scene.ts'
import { COUNT } from '../../stage/type.ts'
import { type Mark, dot, pop, radius } from './data-dots.ts'
import { SAID } from './data-said.ts'
import { alpha, fx, rise, show } from './motion.ts'
import { EASE, run } from './timeline.ts'

/**
 * A dot in the column, the second its gauge lands on the map, and whether no
 * pass reaches the gauge.
 */
interface Dotted {
  at: number
  gap: boolean
  node: SVGGElement
  x: number
  y: number
}

/**
 * The times a pass was due over a gauge, and the looks the fetched passes hold.
 */
export const DUE = 3309
export const HELD = 3173
const NETS = [
  ['lowcost', 'NERACOOS', SAID.neracoos],
  ['noaa', 'NOAA', SAID.noaa],
  ['usgs', 'USGS', SAID.usgs]
] as const

/**
 * A figure counted up to `to` over `length` seconds from `from`.
 */
const counted = (now: number, from: number, length: number, to: number): string =>
  COUNT.format(Math.round(to * run(now, from, length, EASE.out)))

/**
 * How far a spring damped at 0.82, with a perceived length of 0.6 s, has come
 * `seconds` after it is let go.
 */
function sprung(seconds: number): number {
  if (seconds <= 0) return 0
  const damping = 0.82
  const turn = (2 * Math.PI) / 0.6
  const swing = turn * Math.sqrt(1 - damping ** 2)
  const wave = Math.cos(swing * seconds) + ((damping * turn) / swing) * Math.sin(swing * seconds)
  return 1 - Math.exp(-damping * turn * seconds) * wave
}

/**
 * A figure's part `seconds` into its rise: fading in as it springs up into
 * place.
 */
function lift(part: SVGElement, seconds: number): void {
  const p = sprung(seconds)
  alpha(part, p)
  part.setAttribute('transform', `translate(0 ${fx(12 * (1 - p))})`)
}

/**
 * A mark settled `p` of the way down into place, fading in over the whole of
 * its way.
 */
function settle(part: SVGElement, p: number): void {
  alpha(part, p)
  part.setAttribute('transform', `translate(0 ${fx(10 * (1 - p))})`)
}

/**
 * The width a run of words takes, measured once the faces load.
 */
function widthOf(text: SVGTextElement): number {
  try {
    return text.getComputedTextLength()
  } catch {
    return 0
  }
}

/**
 * The day counter the mesh winds under, and its painter at a day of the cycle.
 */
function days(sc: Scene, parent: Element) {
  const group = sc.g({}, parent)
  const label = sc.text(80, 300, 'DAY', 'tk-label tk-is-ink tk-halo', {}, group)
  const count = sc.text(80, 366, '0', 'tk-fig-m tk-halo', {}, group)
  const of = sc.text(80, 468, '21 days', 'tk-fig-s tk-is-toronto tk-halo', {}, group)
  const again = sc.text(80, 506, 'THEN THE TRACKS REPEAT', 'tk-label tk-is-ink tk-halo', {}, group)
  return (now: number, day: number): void => {
    settle(label, run(now, SAID.swot, 0.6))
    settle(count, run(now, SAID.swot + 0.08, 0.6))
    settle(of, run(now, SAID.twentyOne - 0.2, 0.6))
    settle(again, run(now, SAID.twentyOne - 0.1, 0.6))
    count.textContent = String(Math.min(21, Math.floor(day)))
    show(group, 1 - run(now, SAID.swaths - 0.1, 0.5))
  }
}

/**
 * One source's dots from `y` down, 12 to a line.
 */
function rowOf(sc: Scene, list: readonly Mark[], parent: Element, y: number): Dotted[] {
  return list.map((mark, index) => {
    const x = 92 + 26 * (index % 12)
    const row = y + 42 + 32 * Math.floor(index / 12)
    return { at: mark.at, gap: mark.gap, node: dot(sc, mark.gauge, parent, x, row).node, x, y: row }
  })
}

/**
 * The gauges by source, a row each: the source's name, its count, and one dot
 * a gauge, the Kennebec's first, then the most passes. Returns the dots.
 */
function sources(sc: Scene, marks: readonly Mark[], parent: Element) {
  const group = sc.g({ opacity: 0 }, parent)
  sc.text(80, 258, 'EACH GAUGE, BY SOURCE', 'tk-label', {}, group)
  const dots: Dotted[] = []
  const unders: { at: number; rule: SVGRectElement; width: number }[] = []
  let y = 300
  for (const [network, name, at] of NETS) {
    const list = marks
      .filter(mark => mark.gauge.network === network)
      .toSorted((a, b) => (b.gap ? -1 : b.gauge.numbers.length) - (a.gap ? -1 : a.gauge.numbers.length))
    const title = sc.text(80, y, name, `tk-label tk-dt-t-${network}`, {}, group)
    sc.text(470, y, String(list.length), `tk-label tk-end tk-dt-t-${network}`, {}, group)
    unders.push({
      at,
      rule: sc.el(
        'rect',
        { class: `tk-dt-under tk-dt-${network}`, height: 4, rx: 2, width: 0, x: 80, y: y + 12 },
        group
      ),
      width: widthOf(title) || name.length * 17
    })
    dots.push(...rowOf(sc, list, parent, y))
    y += 64 + 32 * Math.ceil(list.length / 12)
  }
  for (const [index, passes] of [1, 2, 3, 4].entries()) {
    const x = 92 + 56 * index
    sc.el(
      'circle',
      {
        class: 'tk-dt-key',
        cx: x,
        cy: y,
        r: radius(passes),
        style: `fill:color-mix(in srgb, var(--tm-quiet) ${44 + 14 * passes}%, var(--tm-page))`
      },
      group
    )
    sc.text(x + 16, y + 8, String(passes), 'tk-label tk-is-ink', {}, group)
  }
  sc.text(320, y + 8, 'PASSES', 'tk-label', {}, group)
  return { dots, group, unders, y }
}

/**
 * The column on `parent`, and its painter at `now` and a day of the cycle.
 */
export function column(sc: Scene, marks: readonly Mark[], parent: Element) {
  const counter = days(sc, parent)
  const { dots, group, unders, y } = sources(sc, marks, parent)
  const gap = sc.g({ opacity: 0 }, parent)
  for (const { x, y: cy } of dots.filter(held => held.gap)) {
    sc.el('circle', { class: 'tk-dt-capsule', cx: x, cy, r: 15 }, gap)
  }
  sc.el('circle', { class: 'tk-dt-capsule', cx: 92, cy: y + 48, r: 15 }, gap)
  sc.el('circle', { class: 'tk-dt-dot tk-dt-gap', cx: 92, cy: y + 48, r: 7.5 }, gap)
  sc.text(124, y + 56, 'KENNEBEC: NO PASS', 'tk-label', {}, gap)
  const rule = sc.el('path', { class: 'tk-dt-rule', d: `M80 ${y + 88}H440`, opacity: 0 }, parent)
  const held = sc.text(232, y + 160, '0', 'tk-fig-m tk-end tk-is-toronto', {}, parent)
  const slash = sc.text(248, y + 160, '/', 'tk-fig-m', { opacity: 0 }, parent)
  const due = sc.text(292, y + 160, '0', 'tk-fig-m', {}, parent)
  const label = sc.text(80, y + 206, 'LOOKS HELD / DUE', 'tk-label', {}, parent)
  return (now: number, day: number): void => {
    counter(now, day)
    show(group, run(now, SAID.several - 0.2, 0.5))
    for (const { at, node, x, y: dy } of dots) pop(node, x, dy, now - at)
    for (const { at, rule: under, width } of unders) under.setAttribute('width', fx(width * run(now, at, 0.7)))
    rise(gap, run(now, SAID.gap, 0.6), 10)
    show(rule, run(now, SAID.looks - 0.6, 0.5))
    for (const [index, part] of [due, slash, label].entries()) lift(part, now - SAID.looks + 0.25 - 0.09 * index)
    lift(held, now - SAID.hold + 0.25)
    due.textContent = counted(now, SAID.looks, 1.1, DUE)
    held.textContent = counted(now, SAID.hold, 1.2, HELD)
  }
}
