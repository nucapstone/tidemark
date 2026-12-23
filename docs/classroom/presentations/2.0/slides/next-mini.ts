/**
 * The four pictures in slide 12's plan. Each uses the same schematic row
 * of five gauges and measures time from its medallion's arrival.
 */
import { lerp, smoothstep } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { stroke } from './casebook-icons.ts'
import * as move from './motion.ts'
import * as bars from './next-bars.ts'
import type { PLAN } from './next-data.ts'
import { run } from './timeline.ts'

type Kind = (typeof PLAN)[number]['kind']
type Row = readonly ReturnType<typeof bars.column>[]

const { BLUE, DOT, RIM } = bars
const HEIGHTS = [
  [26, 16],
  [34, 12],
  [22, 20],
  [30, 14],
  [28, 18]
] as const

/**
 * How far a move or a fade of a looping picture has come, eased at both ends.
 */
const ramp = (now: number, from: number, length: number): number => run(now, from, length, smoothstep)

/**
 * An outline follows the survey marks and leaves a tick above each one.
 */
function check(sc: Scene, parent: Element, row: Row) {
  const box = sc.el(
    'rect',
    {
      fill: 'none',
      rx: 4,
      stroke: 'var(--tm-ink)',
      'stroke-width': 2.2,
      width: 22,
      x: -11
    },
    parent
  )
  const ticks = row.map(({ cx, top }) => stroke(sc, parent, `M${cx - 6} ${top - 14}l4 4l8 -9`, RIM, 2.6))
  return (t: number): void => {
    const k = (t / 0.82) % 8
    const j = Math.floor(k)
    const prev = row[Math.max(0, Math.min(4, j - 1))]!
    const here = row[Math.min(4, j)]!
    const p = ramp(k % 1, 0, 0.45)
    move.place(box, lerp(prev.cx, here.cx, p), lerp(prev.top, here.top, p) - 3)
    box.setAttribute('height', move.fx(lerp(prev.survey, here.survey, p) + 6))
    move.alpha(box, ramp(k, 0, 0.3) - ramp(k, 5.2, 0.4))
    ticks.forEach((tick, i) => {
      const on = ramp(k, i + 1.15, 0.35) * (1 - ramp(k, 7, 0.6))
      move.alpha(tick, on)
      move.place(tick, 0, -5 * (1 - on))
    })
  }
}

/**
 * The dashed frame picks a different gauge to leave out on each step.
 */
function frame(sc: Scene, parent: Element, row: Row) {
  const box = sc.el(
    'rect',
    {
      fill: 'none',
      height: 62,
      rx: 6,
      stroke: BLUE,
      'stroke-dasharray': '5 4',
      'stroke-width': 2.2,
      width: 32,
      x: -16,
      y: -60
    },
    parent
  )
  return (t: number): void => {
    const k = (t / 1.1) % row.length
    const j = Math.floor(k)
    const prev = Math.max(0, j - 1)
    const p = ramp(k % 1, 0, 0.45)
    const show = ramp(k, 0, 0.3) - ramp(k, row.length - 0.3, 0.3)
    move.place(box, lerp(row[prev]!.cx, row[j]!.cx, p), 0)
    move.alpha(box, show)
    row.forEach(({ group }, i) => {
      const held = (i === j ? p : 0) + (i === prev ? 1 - p : 0)
      move.alpha(group, 1 - 0.7 * show * held)
    })
  }
}

/**
 * A new pass extends coverage to the last two gauges.
 */
function pass(sc: Scene, parent: Element, row: Row) {
  const cy = -102
  const cx = 48
  stroke(sc, parent, `M-104 ${cy}H104`, RIM, 2)
  for (const [x, indices] of [
    [-66, [0, 1]],
    [-18, [1, 2]]
  ] as const) {
    for (const i of indices) {
      const d = `M${x} ${cy + 6}L${row[i]!.cx} ${row[i]!.top - 5}`
      stroke(sc, parent, d, RIM, 1.2, { 'stroke-opacity': 0.5 })
    }
    sc.el('circle', { cx: x, cy, fill: DOT, r: 6 }, parent)
  }
  const links = row.slice(3).map(bar => {
    const d = `M${cx} ${cy + 10}L${bar.cx} ${bar.top - 5}`
    return stroke(sc, parent, d, RIM, 2, { 'stroke-dasharray': '4 4' })
  })
  const ring = sc.el(
    'circle',
    {
      cx,
      cy,
      fill: 'var(--tm-page)',
      r: 10,
      stroke: BLUE,
      'stroke-dasharray': '4 3',
      'stroke-width': 2
    },
    parent
  )
  const dot = sc.el('circle', { cx, cy, fill: DOT }, parent)
  return (t: number): void => {
    for (const link of links) link.setAttribute('stroke-dashoffset', move.fx(-t * 16))
    ring.setAttribute('stroke-dashoffset', move.fx(t * 10))
    dot.setAttribute('r', move.fx(4.5 + 1.2 * Math.sin(t * 3)))
  }
}

/**
 * All four pictures draw about the origin, at the foot of the middle bar.
 */
export function miniature(sc: Scene, parent: Element, kind: Kind) {
  const row = HEIGHTS.map(([own, survey], i) => bars.column(sc, parent, 36 * i - 72, 0, 14, own, survey))
  stroke(sc, parent, 'M-96 0H96', bars.AXIS, 2)
  if (kind === 'frame') return frame(sc, parent, row)
  if (kind === 'check') return check(sc, parent, row)
  if (kind === 'pass') return pass(sc, parent, row)
  return (t: number): void => {
    row.forEach(({ high }, i) => {
      const lift = ramp(t, i * 0.09, 0.7)
      move.place(high, 0, -lift * (9 + 3.5 * Math.sin(t * 2.2 - i * 0.7)))
    })
  }
}
