/**
 * Slide 2's figure rail: one block grammar of figure, label, and line hung from
 * a rule in its hue, the price staff with NOAA's five and the lab's gauges on
 * its floor, and the closing gauge whose sensor height is the unknown.
 */
import { clamp, node } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { ACTIVE } from '../../stage/gauges.ts'
import { fx } from './motion.ts'
import { inOut } from './opening-motion.ts'
import * as m from './readers-motion.ts'

/**
 * The rail's three baselines.
 */
const FIG = 288
const LABEL = 334
const LINE = 372
/**
 * How far a block's rule stands left of its words.
 */
const GUT = 22
/**
 * The price staff's floor at $100 and the height of each tenfold above it.
 */
const FLOOR = 414
const DECADE = 42
const PRICES = ['$100', '$1K', '$10K', '$100K', '$1M'] as const

/**
 * The lab's gauges, one for each place.
 */
const LAB = new Set(ACTIVE.filter(gauge => gauge.network === 'lowcost').map(gauge => gauge.name)).size

const height = (price: number): number => FLOOR - (Math.log10(price) - 2) * DECADE

/**
 * One block on the rail, `outer` fading it as it leaves the frame and `words`
 * rising on its cue.
 */
export interface Block {
  figure: SVGTextElement
  label: SVGTextElement
  line: SVGTextElement
  outer: SVGGElement
  rule: SVGPathElement
  words: SVGGElement
  x: number
}

/**
 * A block at `x` in the hue `hue` names, its rule running down to `foot`.
 */
export function block(
  sc: Scene,
  parent: Element,
  x: number,
  hue: string,
  [big, caption, under]: readonly [string, string, string],
  foot = LINE + 8
): Block {
  const outer = sc.g({ class: `tk-hue-${hue}` }, parent)
  const words = sc.g({}, outer)
  const rule = sc.el('path', { class: 'tk-rule', d: `M${x - GUT} ${FIG - 64}V${foot}` }, outer)
  const figure = sc.text(x, FIG, big, 'tk-fig tk-big', {}, words)
  const label = sc.text(x, LABEL, caption, 'tk-label-ink', {}, words)
  const line = sc.text(x, LINE, under, 'tk-lede', {}, words)
  return { figure, label, line, outer, rule, words, x }
}

/**
 * Draws a block's rule from `rule` and raises its words from `words`.
 */
function arrive(part: Block, t: number, rule: number, words: number, dy = 18): void {
  m.stroke(part.rule, m.run(t, rule, 0.6))
  m.rise(part.words, t, words, dy)
}

/**
 * Lifts `part` up and away from `start`.
 */
function leave(part: SVGElement, t: number, start: number, length = 0.7): void {
  const gone = m.run(t, start, length, inOut)
  m.shift(part, 1 - gone, -24 * gone)
}

/**
 * The opening block, standing on the rail until the forecast points are named.
 */
export function opening(sc: Scene): (t: number) => void {
  const stage = sc.g()
  const part = block(sc, stage, 102, 'ink', [
    '20 km',
    'Two gauges, one coast',
    'Machias, and the federal gauge east of it'
  ])
  return t => {
    arrive(part, t, 0.2, 0.4)
    part.figure.textContent = `${Math.round(20 * m.run(t, 0.4, 0.9, u => m.out(u, 3)))} km`
    leave(stage, t, m.CUE.sixteen - 1.6, 0.6)
  }
}

/**
 * The forecast points: the count of them as the speaker reaches it.
 */
export function forecast(sc: Scene, parent: Element, x: number): { part: Block; paint: (t: number) => void } {
  const part = block(sc, parent, x, 'toronto', ['16', 'Forecast points, 2022', 'thinning out to the east'])
  const cue = m.CUE.sixteen - 0.05
  return {
    part,
    paint(t) {
      arrive(part, t, cue - 0.9, cue - 0.7)
      part.figure.textContent = String(Math.round(16 * m.run(t, cue - 0.7, 0.7, u => m.out(u, 3))))
    }
  }
}

/**
 * The price staff's tube, its scale and NOAA's span of prices on a log scale
 * from `x`, painted from the word that names NOAA.
 */
function staffAt(sc: Scene, parent: Element, x: number): (t: number) => void {
  const [tx, r, base] = [x + 14, 11, FLOOR + 8]
  const bulb = Math.hypot(r, base - FLOOR + 2)
  const [full, low, top] = [height(1e6) - 14, height(75_000), height(1e6) - 22]
  const group = sc.g({}, parent)
  const tube = sc.el(
    'path',
    {
      class: 'tk-tube',
      d: `M${tx - r} ${FLOOR - 2}V${top + r}A${r} ${r} 0 0 1 ${tx + r} ${top + r}V${FLOOR - 2}A${bulb.toFixed(2)} ${bulb.toFixed(2)} 0 1 1 ${tx - r} ${FLOOR - 2}Z`
    },
    group
  )
  const rungs = PRICES.map((_, i) =>
    sc.el('path', { class: 'tk-tube', d: `M${tx + r + 4} ${height(10 ** (i + 2))}h10` }, group)
  )
  sc.el('circle', { class: 'tk-mercury-pale', cx: tx, cy: base, r: bulb - 5 }, group)
  sc.el('rect', { class: 'tk-mercury-pale', height: FLOOR - full, rx: 6, width: 12, x: tx - 6, y: full }, group)
  const ticks = PRICES.map((words, i) =>
    sc.text(x - 16, height(10 ** (i + 2)) + 8, words, 'tk-label-ink tk-end tk-tick', {}, group)
  )
  const span = sc.el(
    'rect',
    { class: 'tk-mercury tk-up', height: low - full, rx: 6, width: 12, x: tx - 6, y: full },
    group
  )
  const houses = Array.from({ length: 5 }, (_, i) => {
    const at = sc.g({ transform: `translate(${tx + r + 22 + i * 12} ${fx(height(3e5))}) scale(0.8)` }, group)
    const house = sc.g({}, at)
    sc.el('path', { class: 'tk-house-body', d: 'M-7 8V-1.5L0 -8.5L7 -1.5V8Z' }, house)
    sc.el('rect', { class: 'tk-house-window', height: 5, rx: 0.8, width: 4, x: -2, y: 1 }, house)
    return house
  })
  const cue = Math.max(m.CUE.noaa - 0.2, m.TAKE.starts[1]!)
  return t => {
    m.fade(group, m.run(t, cue, 0.3))
    m.stroke(tube, m.run(t, cue, 0.9))
    rungs.forEach((rung, i) => m.stroke(rung, m.run(t, m.CUE.noaa + i * 0.14, 0.42)))
    ticks.forEach((tick, i) => m.rise(tick, t, m.CUE.noaa + 0.06 + i * 0.14, 8))
    const grown = m.run(t, m.CUE.price, m.CUE.million - m.CUE.price + 0.6, inOut)
    m.fade(span, grown)
    span.style.transform = `scaleY(${(0.12 + 0.88 * grown).toFixed(3)})`
    houses.forEach((house, i) => {
      const p = m.spring(t, m.CUE.five - 0.45 + i * 0.09, 0.32, 0.8)
      m.shift(house, p, -150 * (1 - p))
    })
  }
}

/**
 * The staff, NOAA's figure beside it, and the lab's gauges on its floor, all
 * lifting away as the storm is named. `x` is where the staff stands.
 */
export function costs(sc: Scene, parent: Element, x: number): { parts: Block[]; paint: (t: number) => void } {
  const all = sc.g({}, parent)
  const inner = sc.g({}, all)
  const staff = staffAt(sc, inner, x)
  const five = block(sc, inner, x + 136, 'celadon', ['5', 'NOAA stations in Maine', '$75,000 to over $1,000,000 each'])
  const hundreds = block(
    sc,
    inner,
    x + 136 + 470,
    'apricot',
    ['$100s', 'Each lab gauge', `${LAB} along the coast so far`],
    FLOOR + 6
  )
  // WebKit scales a `text` about the wrong origin under `fill-box`, so the figure pops as a group.
  const count = sc.g({}, five.words)
  count.append(five.figure)
  const [pitch, half] = [21, 6]
  const first = hundreds.x - GUT - 14 - half - (LAB - 1) * pitch
  const lead = sc.el(
    'path',
    { class: 'tk-floor', d: `M${fx(x + 14 + Math.hypot(11, 10) + 8)} ${FLOOR}H${first - half - 6}` },
    inner
  )
  const rings = Array.from({ length: LAB }, (_, i) => {
    const at = sc.g({ transform: `translate(${first + i * pitch} ${FLOOR})` }, inner)
    const gauge = sc.g({}, at)
    sc.el('rect', { class: 'tk-post', height: 18, rx: 1, width: 3.5, x: -1.75, y: -12 }, gauge)
    sc.el('rect', { class: 'tk-housing', height: 8, rx: 2.5, width: 2 * half, x: -half, y: -17 }, gauge)
    return gauge
  })
  return {
    parts: [five, hundreds],
    paint(t) {
      staff(t)
      m.stroke(five.rule, m.run(t, m.CUE.price - 0.2, 0.6))
      m.rise(five.label, t, m.CUE.price - 0.03, 14)
      m.rise(five.line, t, m.CUE.price + 0.13, 14)
      m.pop(count, t, m.CUE.five, 0.3)
      m.fade(lead, m.run(t, m.CUE.hundreds - 0.3, 0.6))
      rings.forEach((ring, i) => m.pop(ring, t, m.CUE.hundreds - 0.2 + i * 0.045, 0.1))
      arrive(hundreds, t, m.CUE.hundreds - 0.2, m.CUE.hundreds)
      const gone = m.run(t, m.CUE.january, 0.7, inOut)
      m.shift(all, 1 - gone, -24 * gone)
    }
  }
}

/**
 * The close: a tide gauge on its post, its sensor's height dimensioned from the
 * datum, beside the block whose figure is that unknown.
 */
export function closing(sc: Scene): (t: number) => void {
  const [datumY, sensorY, x] = [LINE + 20, FIG - 52, 232]
  const art = sc.g({ 'data-mark': 'gauge' })
  const datum = sc.el('path', { class: 'tk-datum', 'data-close': 'datum', d: `M88 ${datumY}H${x + 60}` }, art)
  const word = sc.text(88, datumY + 30, 'Datum', 'tk-label', {}, art)
  const post = sc.el(
    'rect',
    {
      class: 'tk-post tk-up',
      'data-close': 'post',
      height: datumY + 26 - sensorY - 12,
      rx: 3,
      width: 12,
      x: x - 6,
      y: sensorY + 12
    },
    art
  )
  const beam = sc.el('path', { class: 'tk-cone', d: `M${x} ${sensorY + 14}L${x - 26} ${datumY}H${x + 26}Z` }, art)
  const sensor = sc.el(
    'rect',
    { class: 'tk-sensor', 'data-close': 'sensor', height: 26, rx: 7, width: 44, x: x - 22, y: sensorY - 13 },
    art
  )
  const level = sc.el('path', { class: 'tk-level', d: `M${x - 98} ${sensorY}H${x - 28}` }, art)
  const rise = m.vee(sc, art, [x - 90, datumY - 9, x - 90, (datumY + sensorY) / 2, x - 90, sensorY + 8], 17, 'bar')
  const unknown = block(sc, node('g', {}, sc.svg), x + 120, 'apricot', [
    '?',
    'Every gauge waits on',
    'one number, the height of its sensor'
  ])
  const cue = m.CUE.crew
  return t => {
    m.fade(art, m.run(t, cue - 0.7, 0.3))
    m.stroke(datum, m.run(t, cue - 0.7, 0.5))
    m.fade(word, m.run(t, cue - 0.7, 0.3))
    post.style.transform = `scaleY(${m.run(t, cue - 0.5, 0.5, m.out).toFixed(3)})`
    m.pop(sensor, t, cue - 0.1)
    m.fade(beam, m.run(t, cue + 0.1, 0.4))
    m.stroke(level, m.run(t, cue + 0.15, 0.3))
    m.stroke(rise.shaft, m.run(t, cue + 0.2, 0.5))
    m.pop(rise.head, t, cue + 0.69)
    arrive(unknown, t, cue - 0.3, cue, 16)
  }
}

/**
 * Fades each block as its left edge crosses the frame's left margin, `camera`
 * being how far the record has ridden.
 */
export function fadeAtEdge(parts: readonly Block[], camera: number): void {
  for (const part of parts) m.fade(part.outer, clamp((part.x - camera - 20) / 140))
}
