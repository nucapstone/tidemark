/**
 * Slide 8's bridge, before the coast: one gauge's passes rain onto an axis
 * with the running median settling among them, a brace spans zero to the
 * median, and the two ways that gap can arise are drawn beside it, a gauge set
 * too high and a satellite reading high. The passes then gather on an arc into
 * the gauge's mark on the coast.
 */
import { clamp, cubicInOut } from '@tidemark/kit/drawing'
import { median } from 'd3-array'

import type { Scene } from '../../beats/scene.ts'
import { glide, lift, quadInOut } from './eased.ts'
import { drawn, fx, show } from './motion.ts'
import { EASE, run } from './timeline.ts'
import { ANCHORS, RADIUS, signed, swarm } from './yardstick-data.ts'
import { SAID } from './yardstick-said.ts'
import { scenes } from './yardstick-scenes.ts'

const BASE = 560
const bx = (value: number): number => 140 + (value + 15) * 24
const smooth = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))

/**
 * The anchor the bridge follows.
 */
const GAUGE = ANCHORS[2]!

/**
 * The gauge's residuals in a fixed shuffle, so the rain falls in no order.
 */
const SHUFFLED = GAUGE.res
  .map((value, k) => [value, (Math.sin(k * 12.9898) * 43758.5453) % 1] as const)
  .toSorted((a, b) => a[1] - b[1])
  .map(([value]) => value)

/**
 * The axis with its zero, its labels, and its heading and count.
 */
function axis(sc: Scene, parent: Element) {
  const pen = (d: string, width: number): SVGPathElement =>
    sc.el('path', { class: 'tk-ys-ink', d, opacity: 0, pathLength: 1, 'stroke-width': width }, parent)
  const lines = [pen(`M${bx(-15)} ${BASE}H${bx(20)}`, 2), pen(`M${bx(0)} ${BASE - 210}V${BASE}`, 2.5)]
  const marks = [-10, -5, 0, 5, 10, 15, 20].map(value =>
    sc.text(
      bx(value),
      BASE + 36,
      value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0',
      value ? 'tk-label tk-mid' : 'tk-label tk-mid tk-is-ink',
      {},
      parent
    )
  )
  const count = sc.text(80, 344, 'PASSES 0', 'tk-mono tk-is-quiet', {}, parent)
  const words = [...marks, sc.text(80, 300, 'ONE GAUGE, EVERY PASS', 'tk-label tk-is-ink', {}, parent), count]
  return {
    count,
    paint(now: number): void {
      lines.forEach(line => {
        drawn(line, run(now, 0.1, 0.7, glide))
        show(line, run(now, 0.1, 0.15, glide))
      })
      words.forEach((word, k) => lift(word, now, 0.25 + 0.04 * k, 8))
    }
  }
}

/**
 * The passes as dots on the swarm, the running median's line and figure, and
 * the brace over the gap from zero to the final median.
 */
function rain(sc: Scene, parent: Element, count: SVGElement) {
  const rows = swarm(SHUFFLED.map(bx), BASE - 100, 90, RADIUS)
  const dots = SHUFFLED.map((value, k) =>
    sc.el(
      'circle',
      {
        class: 'tk-ys-fill',
        cx: bx(value).toFixed(1),
        cy: rows[k]!.toFixed(1),
        opacity: 0,
        r: RADIUS,
        style: GAUGE.hue
      },
      parent
    )
  )
  const rule = `M0 ${BASE - 210}V${BASE + 4}`
  const halo = sc.el('path', { class: 'tk-ys-halo', d: rule, opacity: 0, 'stroke-width': 10 }, parent)
  const line = sc.el('path', { class: 'tk-ys-water', d: rule, opacity: 0, 'stroke-width': 4 }, parent)
  const label = sc.text(0, BASE - 226, '', 'tk-fig-s tk-mid tk-is-toronto', { opacity: 0, style: 'font-size:30px' }, parent)
  let held = -1
  return {
    dots,
    rows,
    paint(now: number, end: number): void {
      const n = Math.floor(run(now, SAID.passes, end - SAID.passes, EASE.line) * dots.length)
      if (n !== held) {
        held = n
        dots.forEach((dot, k) => dot.setAttribute('opacity', k < n ? '1' : '0'))
        count.textContent = `PASSES ${n}`
        if (n) {
          const mid = median(SHUFFLED.slice(0, n))!
          for (const part of [halo, line]) part.setAttribute('transform', `translate(${fx(bx(mid))} 0)`)
          label.setAttribute('x', fx(bx(mid)))
          label.textContent = `${signed(mid)} cm`
        }
      }
    },
    show(now: number, gone: number): void {
      for (const part of [halo, line, label]) show(part, run(now, SAID.median - 0.2, 0.3, glide) * (1 - gone))
    }
  }
}

/**
 * The bridge: its painter reads the second `now` on the slide's recording,
 * with the passes setting out at `out` for the mark at (`tx`, `ty`).
 */
export function bridge(sc: Scene, parent: Element, out: number, [tx, ty]: readonly [number, number]) {
  const back = sc.g({}, parent)
  const lines = axis(sc, back)
  const pair = [bx(Math.min(0, GAUGE.median)), bx(Math.max(0, GAUGE.median))] as const
  const brace = sc.el(
    'path',
    {
      class: 'tk-ys-ink',
      d: `M${pair[0]} ${BASE + 52}V${BASE + 64}H${pair[1]}V${BASE + 52}M${(pair[0] + pair[1]) / 2} ${BASE + 64}V${BASE + 76}`,
      opacity: 0,
      pathLength: 1,
      'stroke-width': 2.5
    },
    back
  )
  const sea = scenes(sc, back, { at: [(pair[0] + pair[1]) / 2, BASE + 64], node: brace })
  const falling = rain(sc, parent, lines.count)
  const xs = SHUFFLED.map(bx)
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const early = xs.map(x => ((x - left) / Math.max(1, right - left)) * 0.3)
  const rainEnd = SAID.misplaced - 0.5
  return {
    paint(now: number): void {
      back.setAttribute('opacity', fx(1 - run(now, out, 0.6, quadInOut)))
      lines.paint(now)
      drawn(brace, run(now, SAID.misplaced - 0.2, 0.5, glide))
      show(brace, run(now, SAID.misplaced - 0.2, 0.15, glide))
      sea.paint(now, SAID.misplaced - 0.7, out + 0.7)
      falling.paint(now, rainEnd)
      const f = run(now, out, SAID.anchors - out, EASE.line)
      falling.show(now, smooth(f / 0.5))
      falling.dots.forEach((dot, k) => {
        const u = clamp((f - early[k]!) / 0.7)
        const e = cubicInOut(u)
        dot.setAttribute('cx', fx(xs[k]! + (tx - xs[k]!) * e))
        dot.setAttribute('cy', fx(falling.rows[k]! + (ty - falling.rows[k]!) * e - 70 * Math.sin(Math.PI * e)))
        dot.setAttribute('r', (RADIUS * (1 - 0.35 * e)).toFixed(2))
        if (u > 0) dot.setAttribute('opacity', fx(1 - smooth((u - 0.8) / 0.2)))
      })
    }
  }
}
