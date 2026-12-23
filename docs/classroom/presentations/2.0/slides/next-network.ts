/**
 * The network above slide 12's gauge row. Each link follows the pass
 * schedule, and only the five anchors used for the yardstick carry plates.
 */
import { lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { BOX } from '../../stage/schemas.ts'
import { stroke } from './casebook-icons.ts'
import { glide, quadInOut, quadOut, sprung, through } from './eased.ts'
import * as move from './motion.ts'
import * as bars from './next-bars.ts'
import * as data from './next-data.ts'
import { RECORDING, SAID } from './next-said.ts'
import { EASE, run } from './timeline.ts'

const { BASE, COVERED, HUB_AT, PASSES, RAIL, ROW, SLOTS } = data
const { BLUE, DOT, PEN, RIM } = bars
const FRAME_TOP = BASE - 124
const INK = 'var(--tm-ink)'
const LEFT = ROW.start - ROW.width / 2
const PORT = 'Hohonu_tide_Port_Clyde_ME'
const SECOND = RECORDING.starts[1]!

/**
 * The last pass reaches toward the open places on the Kennebec.
 */
function gap(sc: Scene) {
  const slots = SLOTS.map(cx => {
    const d = `M${move.fx(cx - ROW.width / 2)} ${BASE}v-60h${ROW.width}v60`
    return stroke(sc, sc.svg, d, `stroke:${INK}`, 2, { 'stroke-dasharray': '4 4', 'stroke-linecap': 'butt' })
  })
  const x = SLOTS.reduce((sum, cx) => sum + cx, 0) / Math.max(1, SLOTS.length)
  const d = `M${ROW.hub1} ${RAIL + 22}C${ROW.hub1} 390 ${x} 420 ${x} ${BASE - 104}`
  const reach = stroke(sc, sc.svg, d, `stroke:${INK}`, 2, {
    'stroke-dasharray': '7 6',
    'stroke-linecap': 'butt'
  })
  const label = sc.text(ROW.end + ROW.width / 2, BASE - 74, 'NO PASS YET', 'tk-label-ink tk-end')
  return (now: number): void => {
    slots.forEach((slot, i) => move.alpha(slot, run(now, SAID.kennebec - 0.3 + i * 0.07, 0.5)))
    move.alpha(reach, run(now, SAID.kennebec, 0.9))
    bars.settle(label, bars.arrived(now, SAID.kennebec + 0.3), 10)
  }
}

/**
 * Each covered gauge stands over the baseline, with room for a survey
 * check and an anchor plate.
 */
function columns(sc: Scene) {
  return COVERED.map((g, i) => {
    const cx = ROW.start + i * data.STEP
    const h = data.HEIGHTS[i]!
    const bar = bars.column(sc, sc.svg, cx, BASE, ROW.width, h.own, h.survey)
    const cap = data.anchored(g.station)
      ? sc.el('rect', {
          fill: 'var(--tk-celadon)',
          height: 8,
          rx: 2,
          width: ROW.width + 4,
          x: bar.left - 2,
          y: BASE + 5
        })
      : null
    const check = sc.el('rect', {
      fill: 'none',
      height: h.survey + 6,
      rx: 3,
      stroke: INK,
      'stroke-width': 2.5,
      width: ROW.width + 6,
      x: bar.left - 3,
      y: bar.top - 3
    })
    return Object.assign(bar, { cap, check, g })
  })
}

/**
 * A ring widening from a gauge's foot, its stroke growing with it, as it
 * flashes, holds, and fades.
 */
function wave(ring: SVGElement, now: number, start: number): void {
  bars.widen(ring, 11, quadOut((now - start) / 1.6))
  move.alpha(ring, 0.86 * through(now, start - 0.05, 1.5, [0, 1, 0.6, 0], EASE.line))
}

/**
 * The survey portion of each bar rises as the two sources part.
 */
function gauges(sc: Scene) {
  const row = columns(sc)
  const port = row.find(bar => bar.g.station === PORT)!
  const d = `M${port.cx - 15} ${BASE}V${FRAME_TOP + 6}q0 -6 6 -6h18q6 0 6 6V${BASE}`
  const box = stroke(sc, sc.svg, d, RIM, 2.5, { pathLength: 1 })
  const label = sc.text(port.cx, BASE + 46, 'PORT CLYDE', 'tk-label-ink tk-mid')
  const title = sc.text(LEFT, BASE + 46, `${row.length} GAUGES SHARE PASSES`, 'tk-label', {
    style: 'fill:var(--tm-link)'
  })
  const base = stroke(sc, sc.svg, `M${LEFT - 20} ${BASE}H${BOX.right}`, bars.AXIS, 1.5, { pathLength: 1 })
  const fixed = row.filter(bar => bar.cap)
  const near = (x: number) => Math.min(...fixed.map(anchor => Math.abs(x - anchor.cx)))
  const spread = row.toSorted((a, b) => near(a.cx) - near(b.cx))
  const rings = [...fixed, ...spread].map(({ cx }, i) => ({
    ring: sc.el('circle', { cx, cy: BASE, fill: 'none', stroke: 'var(--tk-celadon)', 'stroke-width': 2.5 }),
    start: SAID.agency + (i < fixed.length ? 0.15 + i * 0.034 : 0.95 + (i - fixed.length) * 0.034)
  }))
  /* The gauges beside Port Clyde rise one after another, so their count skips its column. */
  const others = row.filter(bar => bar !== port)
  return {
    row,
    paint(now: number): void {
      move.drawn(base, run(now, SAID.any - 0.2, 1, glide))
      move.drawn(box, run(now, SAID.any + 0.5, 0.7, glide))
      const fade = run(now, SECOND + 0.05, 0.3, glide)
      move.alpha(box, now < SAID.any + 0.5 ? 0 : 1 - fade)
      const named = bars.arrived(now, SAID.any + 0.7)
      bars.settle(label, named, 10, -8 * fade)
      move.alpha(label, named - fade)
      bars.settle(title, bars.arrived(now, SECOND + 0.75), 10)
      row.forEach((bar, i) => {
        const start = bar === port ? SAID.any + 0.3 : SECOND + 0.15 + others.indexOf(bar) * 0.036
        const lift =
          3 * run(now, SAID.unknown - 0.2 + i * 0.02, 0.6) + 5 * sprung(now, SAID.split + 0.1 + i * 0.018, 0.3, 0.7)
        move.scaled(bar.group, 1, sprung(now, start, 0.3, 0.7), bar.cx, BASE)
        move.alpha(bar.group, bars.arrived(now, start))
        move.place(bar.high, 0, -lift)
        move.alpha(bar.check, bars.pulse(now, SAID.compare + 0.2 + i * 0.036, 0.9))
      })
      fixed.forEach(({ cap, cx }, i) => {
        move.popped(cap!, run(now, SAID.agency - 0.2 + i * 0.09, 0.7, EASE.spring), 0.2, cx, BASE + 9)
      })
      for (const { ring, start } of rings) wave(ring, now, start)
    }
  }
}

/**
 * The rail pulses on “two”, and the pass over the most gauges lights up
 * when the speaker describes how one pass links several gauges.
 */
function rail(sc: Scene, most: number) {
  const line = stroke(sc, sc.svg, `M${ROW.rail} ${RAIL}H${BOX.right}`, PEN, 2.5, { pathLength: 1 })
  const name = sc.text(LEFT, RAIL + 8, 'PASSES', 'tk-label')
  const hubs = [...PASSES, null].map((pass, i) => {
    const cx = pass === null ? ROW.newHub : HUB_AT.get(pass)!
    const group = sc.g()
    sc.el('circle', { cx, cy: RAIL, fill: 'var(--tm-page)', r: 20, stroke: BLUE, 'stroke-width': 2 }, group)
    const dot = sc.el('circle', { cx, cy: RAIL, fill: DOT, r: 11 }, group)
    const style = pass === null ? 'fill:var(--tm-link)' : ''
    const label = sc.text(cx, RAIL - 36, String(pass ?? 'NEW'), 'tk-label tk-mid', { style })
    const start = pass === null ? SAID.add : SAID.pass - 0.2 + i * 0.07
    const named = pass === null ? SAID.add + 0.2 : SAID.pass + i * 0.05
    return (now: number): void => {
      const pulse =
        pass === null
          ? 0
          : 0.25 * bars.pulse(now, SAID.two - 0.1 + i * 0.05, 0.65) +
            0.25 * bars.pulse(now, SAID.add + 0.3 + i * 0.05, 0.65) +
            (pass === most ? 0.4 * bars.pulse(now, SAID.crosses - 0.2, 0.7) : 0)
      const p = sprung(now, start, 0.3, 0.52)
      move.popped(group, p + pulse / 0.7, 0.3, cx, RAIL)
      move.alpha(group, p)
      bars.settle(label, bars.arrived(now, named), 8)
      dot.setAttribute('r', move.fx(11 + 1.4 * Math.sin(now * 1.8 + i * 0.7)))
    }
  })
  return (now: number): void => {
    move.drawn(line, run(now, SAID.pass - 0.4, 1, glide))
    bars.settle(name, bars.arrived(now, SAID.pass - 0.2), 8)
    for (const paint of hubs) paint(now)
  }
}

/**
 * Pass-to-gauge links sit behind the bars and a second stroke traces
 * each highlighted link.
 */
function connections(
  sc: Scene,
  row: ReturnType<typeof columns>,
  picks: ReturnType<typeof columns>,
  each: number,
  most: number
) {
  const links = sc.g()
  const glows = sc.g()
  sc.svg.prepend(links, glows)
  let cross = 0
  return row.flatMap(bar =>
    bar.g.numbers.map((n, i) => {
      const x = move.fx(bar.cx)
      const hub = move.fx(HUB_AT.get(n)!)
      const d = `M${hub} ${RAIL + 20}C${hub} ${RAIL + 110} ${x} ${bar.top - 90} ${x} ${bar.top - 8}`
      const line = stroke(sc, links, d, PEN, 1.2, { pathLength: 1, 'stroke-opacity': 0.4 })
      const glow = stroke(sc, glows, d, PEN, 4.5, { pathLength: 1 })
      const seen = n === most ? SAID.crosses + cross++ * 0.06 : Infinity
      const hold = picks.includes(bar) ? SAID.leave + picks.indexOf(bar) * each + 0.04 : Infinity
      return { glow, hold, i, line, seen }
    })
  )
}

/**
 * The same links glow first for the busiest pass and then for each gauge
 * held out of the fit. Computing the visible spans from the clock keeps
 * the picture the same after a backward step.
 */
export function network(sc: Scene) {
  const chart = gauges(sc)
  const { row } = chart
  const picks = row.filter((_, i) => i % 3 === 1)
  // 0.21 s off the stretch gives the recording's step of 0.9625 s between gauges.
  const each = Math.max(0.42, (SAID.compare - SAID.leave - 0.21) / picks.length)
  const count = (n: number) => row.filter(bar => bar.g.numbers.includes(n)).length
  const most = PASSES.reduce((a, b) => (count(b) > count(a) ? b : a))
  const hubs = rail(sc, most)
  const waiting = gap(sc)
  const frame = sc.el('rect', {
    fill: 'none',
    height: 120,
    rx: 6,
    stroke: BLUE,
    'stroke-dasharray': '6 5',
    'stroke-width': 2.5,
    width: 28,
    x: -14,
    y: FRAME_TOP
  })
  const paths = connections(sc, row, picks, each, most)
  return {
    first: picks[0]!.cx,
    paint(now: number): void {
      chart.paint(now)
      hubs(now)
      waiting(now)
      const index = Math.max(0, Math.min(picks.length - 1, Math.floor((now - SAID.leave) / each)))
      const at = SAID.leave + index * each
      const from = picks[Math.max(0, index - 1)]!.cx
      const pick = picks[index]!
      move.place(frame, lerp(from, pick.cx, run(now, at, Math.min(0.3, each * 0.4), glide)), 0)
      move.alpha(frame, run(now, SAID.leave, 0.3) - run(now, SAID.leave + picks.length * each, 0.26))
      if (now >= at) move.alpha(pick.group, 1 - 0.75 * bars.pulse(now, at, each))
      paths.forEach(({ glow, hold, i, line, seen }, j) => {
        move.drawn(line, run(now, SAID.pass + 0.3 + j * 0.014, 0.8, glide))
        if (now < SAID.leave) {
          data.span(glow, run(now, SAID.which + 0.3, 0.7, EASE.in), run(now, seen, 0.9, quadInOut))
        } else {
          const to = run(now, hold + i * 0.04, each * 0.5, quadInOut)
          data.span(glow, run(now, hold + each * 0.5 + 0.08, each * 0.3, EASE.in), to)
        }
      })
    }
  }
}
