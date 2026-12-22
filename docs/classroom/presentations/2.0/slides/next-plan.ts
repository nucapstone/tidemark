/**
 * Slide 12's plan. A bead carries the thread to each step just ahead of
 * its word, and a stroke links that step to its part in the network.
 */
import type { Point } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { stroke } from './casebook-icons.ts'
import { quadInOut, quadOut } from './eased.ts'
import * as move from './motion.ts'
import { BLUE, DOT, PEN } from './next-bars.ts'
import * as data from './next-data.ts'
import { miniature } from './next-mini.ts'
import { RECORDING, SAID, heard } from './next-said.ts'
import * as time from './timeline.ts'

const { BASE, BIG, LINE, PLAN, PLAN_X, RAIL, ROW } = data
const {
  arrowTip,
  ends: [start, end],
  radius,
  scale,
  y
} = LINE
const { EASE, run } = time
const THIRD = RECORDING.starts[2]!
const ARRIVALS = PLAN.map(step => step.word - 0.15)
const LAST = ARRIVALS.at(-1)!
const MOVES = ARRIVALS.map((arrival, i) => {
  const from = i ? ARRIVALS[i - 1]! + 0.18 : Math.min(THIRD, SAID.leave - 1.1)
  return [from, Math.max(0.24, arrival - from), PLAN_X[i]!, i ? quadInOut : quadOut] as const
})

function stepRing(sc: Scene, cx: number, filed: boolean) {
  return sc.el('circle', {
    cx,
    cy: y,
    fill: 'none',
    r: radius + 9,
    stroke: BLUE,
    'stroke-linecap': 'round',
    'stroke-width': 3,
    ...(filed ? { pathLength: 1, transform: `rotate(-90 ${cx} ${y})` } : { 'stroke-dasharray': '7 7' })
  })
}

/**
 * A solid ring traces a filed issue and a rotating dashed one marks a
 * step still to come. The picture rises inside the disc's rim.
 */
function medallion(sc: Scene, i: number, target: Point) {
  const { filed, id, kind, line } = PLAN[i]!
  const cx = PLAN_X[i]!
  const at = ARRIVALS[i]!
  const flash = streak(sc, cx, target)
  const disc = sc.g({ 'aria-label': line })
  sc.el(
    'circle',
    {
      cx,
      cy: y,
      fill: 'var(--tm-page)',
      r: radius,
      stroke: BLUE,
      'stroke-opacity': 0.55,
      'stroke-width': 2
    },
    disc
  )
  const ring = stepRing(sc, cx, filed)
  const clip = sc.el('clipPath', { id: sc.id('med') }, sc.defs)
  sc.el('circle', { cx, cy: y, r: radius - 5 }, clip)
  const lift = sc.g({}, sc.g({ 'clip-path': `url(#${clip.id})` }, disc))
  const base = y + scale * (kind === 'pass' ? 51 : 36)
  const group = sc.g({ transform: `translate(${cx} ${base}) scale(${scale})` }, lift)
  const loop = miniature(sc, group, kind)
  const tag = sc.text(cx, y - radius - 20, id, 'tk-label-ink tk-mid', {
    style: filed ? 'fill:var(--tm-link)' : ''
  })
  return (now: number): void => {
    const t = heard(now) - heard(at)
    move.popped(disc, run(t, 0.06, 0.8, EASE.spring), 0.2, cx, y)
    if (filed) move.drawn(ring, run(t, 0.26, 0.9, quadInOut))
    else {
      move.popped(ring, run(t, 0.26, 0.7, EASE.spring), 0.85, cx, y)
      ring.setAttribute('stroke-dashoffset', move.fx(-heard(now) * 9))
    }
    move.rise(tag, run(t, 0.16, 0.7), 8)
    move.rise(lift, run(t, 0.38, 0.7), 22)
    loop(Math.max(0, t - 0.52))
    flash(t)
  }
}

/**
 * A short stroke travels up to the point the step changes.
 */
function streak(sc: Scene, x: number, [cx, cy]: Point) {
  const top = y - radius - 46
  const d = `M${x} ${top}C${x} ${top - 90} ${cx} ${cy + 110} ${cx} ${cy}`
  const path = stroke(sc, sc.svg, d, PEN, 3, { pathLength: 1 })
  const ring = sc.el('circle', { cx, cy, fill: 'none', stroke: BLUE, 'stroke-width': 2.5 })
  return (t: number): void => {
    data.span(path, run(t, 0.5, 0.38, quadOut), run(t, 0.08, 0.42, EASE.in))
    move.ping(ring, t - 0.48, 4.8, 20.8, 0.9)
  }
}

/**
 * The four pictures sit over the bead and the part of the thread it has
 * crossed. The final stretch runs on to the arrow.
 */
export function plan(sc: Scene, first: number) {
  const targets: readonly Point[] = [
    [first, BASE + 12],
    [ROW.start, BASE + 12],
    [ROW.newHub, RAIL + 26],
    [BIG.x + BIG.w / 2, BASE + 12]
  ]
  const clip = sc.el('clipPath', { id: sc.id('thread') }, sc.defs)
  const done = sc.el('rect', { height: 24, x: start, y: y - 12 }, clip)
  const track = stroke(sc, sc.svg, `M${start} ${y}H${end}`, PEN, 2, {
    pathLength: 1,
    'stroke-opacity': 0.4
  })
  const group = sc.g({ 'clip-path': `url(#${clip.id})` })
  stroke(sc, group, `M${start} ${y}H${PLAN_X[0]}`, PEN, 3.5)
  const ahead = stroke(sc, group, `M${PLAN_X[0]} ${y}H${end}`, PEN, 3.5, { 'stroke-dasharray': '10 8' })
  const arrow = stroke(sc, sc.svg, `M${arrowTip - 13} ${y - 10}l13 10l-13 10`, PEN, 2.5)
  const bead = sc.g({ fill: DOT })
  sc.el('circle', { 'fill-opacity': 0.22, r: 15 }, bead)
  sc.el('circle', { r: 7.5 }, bead)
  const parts = targets.map((target, i) => medallion(sc, i, target))
  return (now: number): void => {
    const x = time.steps(now, start, MOVES)
    const tail = run(now, LAST + 0.5, 0.7, quadInOut)
    const width = now < THIRD - 0.2 ? 0 : x - start + tail * (end - PLAN_X[3])
    const pulse = ARRIVALS.reduce((k, at) => k + move.keyed([0, 0.5, 0], run(now, at, 0.42)), 1)
    const arrived = run(now, LAST + 0.7, 0.5)
    move.drawn(track, run(now, THIRD - 0.5, 0.9, quadInOut))
    done.setAttribute('width', move.fx(width))
    ahead.setAttribute('stroke-dashoffset', move.fx(-heard(now) * 14))
    move.place(bead, x, y, pulse)
    move.alpha(bead, run(now, THIRD - 0.1, 0.4))
    move.place(arrow, -10 * (1 - arrived), 0)
    move.alpha(arrow, arrived)
    for (const paint of parts) paint(now)
  }
}
