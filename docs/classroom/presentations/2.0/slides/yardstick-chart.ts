/**
 * Slide 8's chart: the axis of SWOT minus the gauge across the stage with the
 * agency's zero and the median line, the band 5 cm either side of the median,
 * and a strip for each anchor with its median and spread, its bar over the
 * spread, and its passes. The axis zooms from -15 to +20 cm onto -6 to +10 cm,
 * and the reading then slides by the median onto the agency's zero.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { glide, lift, quadInOut, quadOut, sprung, through } from './eased.ts'
import { drawn, fx, scaled, show } from './motion.ts'
import { EASE, run } from './timeline.ts'
import { ANCHORS, CHART, LANES, OFFSET, type View, across, signed } from './yardstick-data.ts'
import { SAID, slideAt } from './yardstick-said.ts'
import { KEY, LAUNCH } from './yardstick-coast.ts'

/**
 * The claim under the chart each beat makes, with the second it comes in and
 * the second it leaves.
 */
const CLAIMS = [
  [`SWOT reads ${OFFSET.toFixed(1)} cm above the gauge at the median.`, SAID.medianClaim, SAID.within - 0.3],
  ['All five within 5 cm, each from over a hundred passes.', SAID.within + 0.9, SAID.those - 0.3],
  [`Those ${OFFSET.toFixed(1)} cm come off every other gauge’s reading.`, SAID.every, Infinity]
] as const
const LABELS = 226
const TICKS = [-15, -10, -5, 0, 5, 10, 15, 20, -6, -4, -2, 2, 4, 6, 8] as const
const tickOf = (value: number): string => (value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0')

/**
 * Where `value` falls once the reading has slid by `sh`.
 */
const slid = (value: number, view: View): number => across(value - view.sh, view.z)

/**
 * The figure for the median line's reading, counted up to the median as the
 * line drops, and back to zero as the reading slides onto the agency's zero.
 */
const reading = (now: number, view: View): number =>
  OFFSET * (run(now, SAID.three - 0.1, 1) - run(view.moved, SAID.those, 1.2))

/**
 * The top rule, the axis's labels, and the agency's zero with its label, whose
 * places follow the zoom.
 */
function furniture(sc: Scene, parent: Element) {
  const rule = sc.el(
    'path',
    { class: 'tk-ys-rule', d: `M80 ${CHART.rule}H1520`, opacity: 0, pathLength: 1, 'stroke-width': 1.5 },
    parent
  )
  const title = sc.text(80, LABELS, 'SWOT − GAUGE, CM', 'tk-label tk-is-ink', {}, parent)
  const labels = sc.g({}, parent)
  const ticks = TICKS.map(value => ({
    before: value % 5 === 0,
    after: value % 2 === 0 && value >= -6 && value <= 10,
    node: sc.text(0, LABELS, tickOf(value), value ? 'tk-label tk-mid' : 'tk-label tk-mid tk-is-ink', {}, labels),
    value
  }))
  const zero = sc.el('path', { class: 'tk-ys-ink', d: '', opacity: 0, pathLength: 1, 'stroke-width': 2.5 }, parent)
  const caption = sc.text(0, 766, 'AGENCY ZERO', 'tk-label tk-mid tk-is-ink', {}, parent)
  return {
    paint(now: number, view: View): void {
      const e = EASE.inOut(view.z)
      for (const { after, before, node, value } of ticks) {
        const x = across(value, view.z)
        node.setAttribute('x', fx(x))
        const o = before && after ? 1 : before ? Math.max(0, 1 - 2 * e) : Math.max(0, 2 * e - 1)
        node.setAttribute('opacity', fx(x < CHART.left - 16 || x > CHART.right + 16 ? 0 : Math.min(1, o)))
      }
      drawn(rule, run(now, LAUNCH + 0.1, 0.9, glide))
      lift(title, now, LAUNCH + 0.3, 8)
      lift(labels, now, LAUNCH + 0.38, 8)
      lift(caption, now, LAUNCH + 0.46, 8)
      const x = across(0, view.z)
      caption.setAttribute('x', fx(x))
      zero.setAttribute('d', `M${fx(x)} ${CHART.top}V${CHART.bottom + 6}`)
      zero.setAttribute('stroke-width', fx(through(now, SAID.those + 1.1, 0.7, [2.5, 6, 2.5], quadInOut)))
      drawn(zero, run(now, LAUNCH + 0.2, 0.8, glide))
      show(zero, run(now, LAUNCH + 0.2, 0.15, glide))
    }
  }
}

/**
 * The band and the median line with its figure, and the mask that knocks the
 * line out behind each strip's figures.
 */
function median(sc: Scene, under: Element, over: Element) {
  const band = sc.el('rect', { class: 'tk-ys-band', height: CHART.bottom - CHART.top, opacity: 0, y: CHART.top }, under)
  const id = sc.id('median')
  const mask = sc.el('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 1600, height: 900 }, sc.defs)
  sc.el('rect', { fill: '#fff', height: 900, width: 1600 }, mask)
  const knocks = LANES.map(y =>
    sc.el('rect', { fill: '#000', height: 28, opacity: 0, rx: 4, width: 132, y: y - 56 }, mask)
  )
  const halo = sc.el(
    'path',
    { class: 'tk-ys-halo', d: '', mask: `url(#${id})`, opacity: 0, pathLength: 1, 'stroke-width': 10 },
    over
  )
  const line = sc.el(
    'path',
    { class: 'tk-ys-water', d: '', mask: `url(#${id})`, opacity: 0, pathLength: 1, 'stroke-width': 4 },
    over
  )
  const label = sc.text(
    0,
    728,
    '+0.0 cm',
    'tk-fig-m tk-mid tk-is-toronto',
    { opacity: 0, style: 'font-size:44px' },
    over
  )
  return {
    knocks,
    paint(now: number, view: View): void {
      const x = slid(OFFSET, view)
      show(band, run(now, SAID.within + 0.2, 0.7, glide))
      band.setAttribute('x', fx(slid(OFFSET - 5, view)))
      band.setAttribute('width', fx(slid(OFFSET + 5, view) - slid(OFFSET - 5, view)))
      for (const part of [halo, line]) {
        part.setAttribute('d', `M${fx(x)} ${CHART.top}V${CHART.bottom}`)
        drawn(part, run(now, SAID.three - 0.25, 0.8, glide))
        show(part, run(now, SAID.three - 0.25, 0.15, glide))
      }
      line.setAttribute('stroke-width', fx(through(now, SAID.steady, 0.8, [4, 7, 4], quadInOut)))
      lift(label, now, SAID.three - 0.1, -12)
      label.setAttribute('x', fx(x))
      const value = reading(now, view)
      label.textContent = `${Math.abs(value) < 0.05 ? '0.0' : signed(value)} cm`
    }
  }
}

function passCount(sc: Scene, stage: Element, index: number) {
  const anchor = ANCHORS[index]!
  const y = LANES[index]!
  const length = (anchor.res.length / 167) * 100
  const strip = sc.el(
    'rect',
    { class: 'tk-ys-fill', height: 6, opacity: 0, rx: 3, width: length, x: KEY.x + 22, y: y + 27, style: anchor.hue },
    stage
  )
  const count = sc.text(
    KEY.x + 32 + length,
    y + 38,
    '0 PASSES',
    'tk-mono tk-is-quiet',
    { opacity: 0, style: 'font-size:18px;letter-spacing:.06em' },
    stage
  )
  const hundred = SAID.hundred - 0.2 + index * 0.08
  return (now: number): void => {
    const grown = run(now, hundred, 0.9)
    scaled(strip, grown, 1, KEY.x + 22, y + 30)
    show(strip, grown)
    show(count, run(now, hundred, 0.2, glide))
    count.textContent = `${Math.round(anchor.res.length * grown)} PASSES`
  }
}

/**
 * One strip's marks over its anchor's median: the tick on its halo, the
 * median and its spread as figures in the anchor's hue, and the bar over the
 * spread.
 */
function lane(sc: Scene, parent: Element, stage: Element, index: number) {
  const anchor = ANCHORS[index]!
  const y = LANES[index]!
  const group = sc.g({ style: anchor.hue }, parent)
  const bar = sc.el('rect', { class: 'tk-ys-fill', height: 6, opacity: 0, rx: 3, y: y + 27 }, group)
  const halo = sc.el('path', { class: 'tk-ys-halo', 'stroke-width': 9 }, group)
  const tick = sc.el('path', { class: 'tk-ys-ink', 'stroke-width': 4 }, group)
  const place = sc.g({}, group)
  const chip = sc.g({}, place)
  const med = sc.text(-6, 0, signed(anchor.median), 'tk-ys-med tk-halo', { 'text-anchor': 'end' }, chip)
  sc.text(6, 0, `± ${anchor.mad.toFixed(1)}`, 'tk-ys-mad tk-halo', { 'text-anchor': 'start' }, chip)
  const paintCount = passCount(sc, stage, index)
  return {
    paint(now: number, view: View): void {
      const x = slid(anchor.median, view)
      const [from, to] = [slid(anchor.median - anchor.mad, view), slid(anchor.median + anchor.mad, view)]
      bar.setAttribute('x', fx(from))
      bar.setAttribute('width', fx(to - from))
      const grown = sprung(now, SAID.spreads - 0.1 + index * 0.09, 0.25, 0.8)
      scaled(bar, grown, 1, x, y + 30)
      bar.setAttribute('opacity', clamp(grown).toFixed(2))
      for (const [k, part] of [halo, tick].entries()) {
        const stand = sprung(now, SAID.within + 0.6 + index * 0.09 + k * 0.045, 0.35, 0.6)
        part.setAttribute('d', `M${fx(x)} ${y - 28}V${y + 28}`)
        scaled(part, 0.4 + 0.6 * stand, 0.4 + 0.6 * stand, x, y)
        part.setAttribute('opacity', clamp(stand).toFixed(2))
      }
      const pop = sprung(now, SAID.within + 0.75 + index * 0.06, 0.3, 0.5)
      place.setAttribute('transform', `translate(${fx(x)} ${y - 34})`)
      scaled(chip, 0.6 + 0.4 * pop, 0.6 + 0.4 * pop, 0, -7)
      chip.setAttribute('opacity', clamp(pop).toFixed(2))
      med.textContent = fixed(anchor.median - OFFSET * run(view.moved, SAID.those, 1.2))
      paintCount(now)
    },
    knock(now: number, view: View, node: SVGElement): void {
      node.setAttribute('x', fx(slid(anchor.median, view) - 68))
      show(node, run(now, SAID.within + 0.75 + index * 0.06, 0.3, glide))
    }
  }
}

const fixed = (value: number): string => (Math.abs(value) < 0.05 ? '0.0' : signed(value))

/**
 * Where the axis stands at `now`, on a scene standing at `beat` with its frame
 * at `frame` milliseconds: parted into strips, zoomed, and slid onto the
 * agency's zero.
 */
export function viewAt(beat: number, frame: number, now: number): View {
  const moved = slideAt(beat, frame, now)
  return {
    moved,
    part: sprung(now, SAID.within - 0.5, 0.18, 1.3),
    sh: OFFSET * sprung(moved, SAID.those, 0.2, 1.4),
    z: run(now, SAID.each + 0.45, 1.6, EASE.line)
  }
}

/**
 * The claims under the chart, and a painter of them at `now`.
 */
export function claims(sc: Scene): (now: number) => void {
  const lines = CLAIMS.map(([words]) => sc.text(80, 838, words, 'tk-lede tk-is-ink', { opacity: 0 }))
  return now => {
    lines.forEach((line, k) => {
      const [, from, until] = CLAIMS[k]!
      const p = sprung(now, from, 0.15, 0.7)
      line.setAttribute('transform', `translate(0 ${fx(10 * (1 - p))})`)
      line.setAttribute('opacity', (Math.min(1, p) * (1 - run(now, until, 0.35, quadOut))).toFixed(2))
    })
  }
}

/**
 * The chart's furniture on the stage, and its band under the dots and its
 * median line and five strips over them in the `world` the zoom clips, and a painter of them at `now` for the
 * axis standing at `view`.
 */
export function chart(sc: Scene, stage: Element, layers: { over: Element; under: Element }) {
  const rule = furniture(sc, stage)
  const lanes = ANCHORS.map((_, index) => lane(sc, layers.over, stage, index))
  const mid = median(sc, layers.under, layers.over)
  return {
    paint(now: number, view: View): void {
      rule.paint(now, view)
      mid.paint(now, view)
      lanes.forEach((one, index) => {
        one.paint(now, view)
        one.knock(now, view, mid.knocks[index]!)
      })
    }
  }
}
