/**
 * Slide 7's last widget: Bar Harbor's record of residuals against days since
 * its first pass. The residual just made flies to its day, the satellite
 * crosses the record and drops each pass's residual at its day, and the passes
 * then leave their days for their values on one axis and melt into a curve,
 * where the offset is an arrow from zero to the median and the spread a
 * bracket either side of it.
 */
import { clamp } from '@tidemark/kit/drawing'

import * as site from '../../stage/site.ts'
import type { Scene } from '../../beats/scene.ts'
import { OFFSET, RESIDUALS } from './bar-harbor.ts'
import { glide, lift as sprungUp, sprung } from './eased.ts'
import { alpha, drawn, fx, popped, scaled, show } from './motion.ts'
import { FLIGHT } from './residual-chain.ts'
import { CARD, HEAD, LEFT, RIGHT, fade, pen } from './residual-ink.ts'
import { RECORDED, SAID } from './residual-said.ts'
import { EASE, run } from './timeline.ts'

/**
 * The record's frame: its left and right, its top and bottom, its length in
 * days, and the residuals it spans in centimeters.
 */
const FRAME = {
  days: 1260,
  high: 20,
  left: LEFT + 56,
  low: -10,
  right: RIGHT - 24,
  bottom: CARD.bottom - 80,
  top: HEAD + 56
} as const
const FLAT = CARD.bottom - 100

const day = (days: number): number => FRAME.left + ((FRAME.right - FRAME.left) * days) / FRAME.days
const level = (cm: number): number =>
  FRAME.bottom - ((FRAME.bottom - FRAME.top) * (cm - FRAME.low)) / (FRAME.high - FRAME.low)
const value = (cm: number): number =>
  FRAME.left + (FRAME.right - FRAME.left) * clamp((cm - FRAME.low) / (FRAME.high - FRAME.low))
const signed = (cm: number): string => `${cm > 0 ? '+' : cm < 0 ? '−' : ''}${Math.abs(cm).toFixed(1)}`

/**
 * The density of the passes' residuals on the value axis, a Gaussian of 0.8 cm
 * about each, as the curve's path and the area under it.
 */
function density(height: number): { area: string; line: string } {
  const kept = RESIDUALS.filter(pass => !pass.left).map(pass => pass.cm)
  const grid = Array.from({ length: Math.round((FRAME.high - FRAME.low) / 0.1) + 1 }, (_, i) => FRAME.low + 0.1 * i)
  const heights = grid.map(g => kept.reduce((sum, cm) => sum + Math.exp(-((g - cm) ** 2) / (2 * 0.8 ** 2)), 0))
  const top = Math.max(...heights)
  const line = grid.map((g, i) => `${i ? 'L' : 'M'}${fx(value(g))} ${fx(FLAT - (height * heights[i]!) / top)}`).join('')
  return { area: `${line}V${FLAT}H${fx(value(FRAME.low))}Z`, line }
}

/**
 * When the record's marks are told: the beat's start, the passes laying down
 * and the second they sort, and when the offset and the spread are named.
 */
const START = RECORDED
const LAID = { from: START + 0.3, to: SAID.residuals + 0.6 } as const
const SORTED = LAID.to + 0.3
const MEDIAN = Math.max(SORTED + 1.1, SAID.offset)
const SPREAD = Math.max(SAID.spread, MEDIAN + 0.9)
const TOP = FLAT - 136
const OFFSET_Y = TOP - 118
const SPREAD_Y = TOP - 40

/**
 * The record's frame: its rules and axes, its title, and one dot a pass.
 */
function plot(sc: Scene, group: Element) {
  const title = sc.text(LEFT, HEAD, 'BAR HARBOR, EVERY PASS, CM', 'tk-label-ink', {}, group)
  const frame = sc.g({}, group)
  const rules = [-5, 5, 10, 15].map(cm =>
    pen(sc, `M${FRAME.left} ${fx(level(cm))}H${FRAME.right}`, 'tk-rs-rule', frame)
  )
  const zero = pen(sc, `M${FRAME.left} ${fx(level(0))}H${FRAME.right}`, 'tk-rs-axis', frame)
  const rows = sc.g({}, frame)
  const cols = sc.g({}, frame)
  for (const cm of [-5, 0, 5, 10, 15])
    sc.text(FRAME.left - 14, level(cm) + 8, cm ? signed(cm).replace('.0', '') : '0', 'tk-label tk-end', {}, rows)
  const floor = pen(sc, `M${FRAME.left} ${FRAME.bottom}H${FRAME.right}`, 'tk-rs-axis', frame)
  for (const days of [0, 400, 800, 1200])
    sc.el('path', { class: 'tk-rs-axis', d: `M${fx(day(days))} ${FRAME.bottom}v8` }, cols)
  for (const days of [400, 800]) sc.text(day(days), FRAME.bottom + 34, String(days), 'tk-label tk-mid', {}, cols)
  sc.text(FRAME.left - 14, FRAME.bottom + 34, 'DAYS', 'tk-label tk-end', {}, cols)
  const dots = RESIDUALS.map(pass =>
    sc.el(
      'circle',
      {
        class: pass.left ? 'tk-rs-dot tk-rs-left' : 'tk-rs-dot',
        cx: fx(day(pass.day)),
        cy: fx(level(pass.cm)),
        r: 5
      },
      group
    )
  )
  const flagged = RESIDUALS.filter(pass => pass.left).map(pass => day(pass.day))
  const left = sc.text(
    (Math.min(...flagged) + Math.max(...flagged)) / 2,
    FRAME.top - 14,
    'LEFT OUT',
    'tk-label tk-halo tk-mid',
    {},
    frame
  )
  const craft = sc.g({}, group)
  site.craft(sc.g({}, craft), 0.6)
  return { cols, craft, dots, floor, frame, left, rows, rules, title, zero }
}

function residualAxis(sc: Scene, group: Element) {
  const axis = sc.g({}, group)
  const shelf = pen(sc, `M${FRAME.left} ${FLAT}H${FRAME.right}`, 'tk-rs-axis', axis)
  const ticks = sc.g({}, axis)
  for (const cm of [-5, 0, 5, 10]) {
    sc.el('path', { class: 'tk-rs-axis', d: `M${fx(value(cm))} ${FLAT}v8` }, ticks)
    sc.text(value(cm), FLAT + 34, cm ? signed(cm).replace('.0', '') : '0', 'tk-label tk-mid', {}, ticks)
  }
  const zeroLine = sc.el(
    'path',
    { class: 'tk-rs-ink-s tk-rs-pen tk-rs-thin', d: `M${fx(value(0))} ${FLAT}V${OFFSET_Y - 22}` },
    axis
  )
  return { axis, shelf, ticks, zeroLine }
}

/**
 * The curve the passes melt into, and the offset and spread marked on it.
 */
function melt(sc: Scene, group: Element) {
  const { axis, shelf, ticks, zeroLine } = residualAxis(sc, group)
  const { area, line } = density(FLAT - TOP)
  const clipId = sc.id('band')
  const [near, far] = [OFFSET.median - OFFSET.mad, OFFSET.median + OFFSET.mad]
  sc.el(
    'rect',
    { height: FLAT - TOP + 10, width: value(far) - value(near), x: value(near), y: TOP - 10 },
    sc.el('clipPath', { id: clipId }, sc.defs)
  )
  const curve = sc.g({}, group)
  sc.el('path', { class: 'tk-rs-wash', d: area }, curve)
  sc.el('path', { class: 'tk-rs-wash tk-rs-wash-mid', 'clip-path': `url(#${clipId})`, d: area }, curve)
  sc.el('path', { class: 'tk-rs-curve', d: line }, curve)
  const middle = sc.el(
    'path',
    { class: 'tk-rs-median', d: `M${fx(value(OFFSET.median))} ${FLAT}V${OFFSET_Y + 12}` },
    group
  )
  const arrow = pen(
    sc,
    `M${fx(value(0))} ${OFFSET_Y}H${fx(value(OFFSET.median) - 2)}m-13 -10l13 10-13 10`,
    'tk-rs-toronto-ink-s tk-rs-bold',
    group
  )
  const offset = sc.text(value(0) - 18, OFFSET_Y + 8, 'OFFSET', 'tk-label tk-end', {}, group)
  const offNum = sc.text(
    value(OFFSET.median) + 18,
    OFFSET_Y + 20,
    signed(OFFSET.median),
    'tk-fig-m tk-is-toronto',
    {},
    group
  )
  const bracket = pen(
    sc,
    `M${fx(value(near))} ${SPREAD_Y + 14}V${SPREAD_Y}H${fx(value(far))}V${SPREAD_Y + 14}`,
    'tk-rs-ink-s tk-rs-thin',
    group
  )
  const spreadL = sc.text(value(near) - 18, SPREAD_Y + 8, 'SPREAD', 'tk-label tk-end', {}, group)
  const spreadN = sc.text(value(far) + 18, SPREAD_Y + 20, `±${OFFSET.mad.toFixed(1)}`, 'tk-fig-m', {}, group)
  return { arrow, axis, bracket, curve, middle, offNum, offset, shelf, spreadL, spreadN, ticks, zeroLine }
}

/**
 * Where each dot goes to join the curve: the shift from its day to its value
 * on the axis, and up from its height to the curve's floor.
 */
const AIM = RESIDUALS.map(pass => [value(pass.cm) - day(pass.day), FLAT - 7 - level(pass.cm)] as const)

/**
 * The plot at `now`: its frame drawn, its dots laid down by the satellite that
 * crosses it, then melted to the curve's axis.
 */
function paintPlot(part: ReturnType<typeof plot>, now: number): void {
  fade(part.title, run(now, START + 0.3, 0.5), 8)
  show(part.frame, 1 - run(now, SORTED - 0.2, 0.5, glide))
  ;[part.floor, part.zero, ...part.rules].forEach((stroke, index) =>
    drawn(stroke, run(now, START - 0.5 + 0.06 * index, 0.48))
  )
  fade(part.rows, run(now, START - 0.2, 0.5), 8)
  fade(part.cols, run(now, START - 0.1, 0.5), 8)
  fade(part.left, run(now, LAID.to + 0.2, 0.5), 8)
  part.dots.forEach((dot, index) => paintDot(dot, index, now))
  const f = (now - LAID.from) / (LAID.to - LAID.from)
  show(part.craft, f > -0.05 && f < 1.05 ? 1 : 0)
  part.craft.setAttribute(
    'transform',
    `translate(${fx(FRAME.left + (FRAME.right - FRAME.left) * clamp(f))} ${FRAME.top - 40})`
  )
}

/**
 * One pass's dot at `now`: flying in if it is the first, dropped at its day,
 * moved to its value on the axis, and gone once the curve takes its place.
 */
function paintDot(dot: SVGElement, index: number, now: number): void {
  const pass = RESIDUALS[index]!
  const cx = day(pass.day)
  const cy = level(pass.cm)
  const [mx, my] = AIM[index]!
  const go = run(
    now,
    SORTED + 0.6 * clamp((value(pass.cm) - FRAME.left) / (FRAME.right - FRAME.left)) + (index % 7) * 0.012,
    1,
    EASE.inOut
  )
  let shown = run(now, LAID.from + ((LAID.to - LAID.from) * pass.day) / FRAME.days - 0.14, 0.14)
  let dx = mx * go
  let dy = my * go
  let scale = 1
  if (index === 0) {
    const fly = run(now, START - 0.7, 1, EASE.inOut)
    shown = Math.max(run(now, SAID.residual + 0.2, 0.3), shown)
    dx += (FLIGHT[0] - cx) * (1 - fly)
    dy += (FLIGHT[1] - cy) * (1 - fly)
    scale = 1 + 1.2 * (1 - fly)
  }
  const leave = pass.left ? run(now, SORTED - 0.2, 0.4, glide) : run(now, SORTED + 1.3, 0.6, glide)
  dot.setAttribute('opacity', (shown * (1 - leave)).toFixed(2))
  dot.setAttribute(
    'transform',
    `translate(${fx(dx)} ${fx(dy)}) translate(${fx(cx)} ${fx(cy)}) scale(${scale.toFixed(2)}) translate(${fx(-cx)} ${fx(-cy)})`
  )
}

/**
 * A figure `p` of the way to its size about (`ox`, `oy`), its opacity
 * following `p`.
 */
function grow(part: SVGElement, p: number, ox: number, oy: number): void {
  popped(part, p, 0.3, ox, oy)
  alpha(part, p)
}

/**
 * The curve and its marks at `now`.
 */
function paintMelt(part: ReturnType<typeof melt>, now: number): void {
  show(part.axis, now >= SORTED ? 1 : 0)
  drawn(part.shelf, run(now, SORTED, 0.7, glide))
  sprungUp(part.ticks, now, SORTED + 0.3, 8)
  scaled(part.zeroLine, 1, run(now, SORTED + 0.5, 0.7, EASE.out), 0, FLAT)
  const swell = run(now, SORTED + 0.9, 1.1, EASE.out)
  scaled(part.curve, 1, swell, 0, FLAT)
  alpha(part.curve, swell)
  scaled(part.middle, 1, run(now, MEDIAN - 0.7, 0.6, EASE.out), 0, FLAT)
  drawn(part.arrow, run(now, MEDIAN - 0.2, 0.6, glide))
  sprungUp(part.offset, now, MEDIAN, 8)
  grow(part.offNum, sprung(now, MEDIAN + 0.3, 0.3, 0.52), value(OFFSET.median) + 18, OFFSET_Y)
  drawn(part.bracket, run(now, SPREAD - 0.3, 0.6, glide))
  sprungUp(part.spreadL, now, SPREAD, 8)
  grow(part.spreadN, sprung(now, SPREAD + 0.3, 0.3, 0.52), value(OFFSET.median + OFFSET.mad) + 18, SPREAD_Y)
}

/**
 * The record on the tape, its dots, and the close that re-sorts them.
 */
export function record(sc: Scene, tape: Element) {
  const group = sc.g({ transform: `translate(0 ${2 * CARD.height})` }, tape)
  const dots = plot(sc, group)
  const curve = melt(sc, group)
  return {
    paint(now: number): void {
      paintPlot(dots, now)
      paintMelt(curve, now)
    }
  }
}
