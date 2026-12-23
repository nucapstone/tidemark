/**
 * The two small scenes slide 8's bridge draws on one water line: a gauge set
 * too high, whose staff lifts, and a satellite reading the sea too high,
 * whose beam lands above the water, each by the same gap, which the brackets
 * beside them measure.
 */
import type { Scene } from '../../beats/scene.ts'
import { cubicIn, glide, lift, quadIn, quadInOut, sprung, through } from './eased.ts'
import { fx, put, scaled, show, stretched } from './motion.ts'
import { EASE, run } from './timeline.ts'
import { SAID } from './yardstick-said.ts'

const WATER = 470
const GAP = 28
const STAFF = 1150
const SAT = 1390
const WIDTH = 192
const PERIOD = 24

/**
 * The water line of a scene from `x0` to `x1`, a wave of the period running
 * along it at phase `phase`.
 */
const wave = (x0: number, x1: number, phase: number): string => {
  let d = ''
  for (let x = x0; x <= x1; x += 4)
    d += `${d ? 'L' : 'M'}${x} ${(WATER - 2.6 * Math.sin((2 * Math.PI * x) / PERIOD + phase)).toFixed(1)}`
  return d
}

/**
 * A scene's ground: the sea's wash and its wave, whose path the painter
 * redraws as the clock runs.
 */
function ground(sc: Scene, cx: number, parent: Element) {
  const group = sc.g({ opacity: 0 }, parent)
  const [x0, x1] = [cx - WIDTH / 2, cx + WIDTH / 2]
  sc.el('rect', { class: 'tk-ys-sea', height: 70, width: WIDTH, x: x0, y: WATER }, group)
  const line = sc.el('path', { class: 'tk-ys-water', d: wave(x0, x1, 0), 'stroke-width': 2.5 }, group)
  return { group, line, paint: (phase: number): void => put(line, 'd', wave(x0, x1, phase)) }
}

/**
 * The second the `k`th of the three brackets starts its pulse.
 */
const pulseAt = (k: number): number => SAID.satellite + 0.7 + 0.14 * k

/**
 * Flat rings on the water at `cx` that open and fade, one for each moment in
 * `at`.
 */
function ripples(sc: Scene, parent: Element, cx: number, at: readonly number[]) {
  const rings = at.map(() =>
    sc.el('ellipse', { class: 'tk-ys-water', cx, cy: WATER + 2, opacity: 0, 'stroke-width': 2 }, parent)
  )
  return (now: number): void =>
    rings.forEach((ring, k) => {
      const p = run(now, at[k]!, 0.9)
      put(ring, 'rx', fx(10 * (1 + 3.2 * p)))
      put(ring, 'ry', fx(3 * (1 + 3.2 * p)))
      put(ring, 'stroke-width', fx(2 * (1 + 3.2 * p)))
      put(ring, 'opacity', fx(p < 1 ? 0.9 * (1 - p) : 0))
    })
}

function gapBracket(sc: Scene, parent: Element, x: number) {
  const d = `M${x} ${WATER - GAP}h8V${WATER}h-8M${x + 8} ${WATER - GAP / 2}h7`
  return sc.el('path', { class: 'tk-ys-ink', d, 'stroke-width': 2.5 }, parent)
}

function gaugeStaff(sc: Scene, parent: Element) {
  const planted = sc.g({ opacity: 0 }, parent)
  const staff = sc.g({}, planted)
  sc.el('rect', { class: 'tk-ys-staff', height: 170, rx: 3, width: 24, x: 1138, y: 360 }, staff)
  sc.el(
    'path',
    {
      class: 'tk-ys-ink',
      d: Array.from({ length: 10 }, (_, k) => `M1138 ${380 + k * 15}h${k % 2 ? 8 : 13}`).join(''),
      'stroke-width': 1.6
    },
    staff
  )
  const zero = sc.el('path', { class: 'tk-ys-ink', d: `M1130 ${WATER}H1170`, 'stroke-linecap': 'round' }, staff)
  const ghost = sc.el(
    'path',
    { class: 'tk-ys-ink', d: `M1130 ${WATER}H1170`, 'stroke-dasharray': '4 4', 'stroke-width': 2 },
    parent
  )
  return { ghost, planted, staff, zero }
}

/**
 * The gauge's scene: a staff with a tick every 15 and a heavy zero, planted
 * with a splash, that lifts by the gap with a wobble beside a ghost of its old
 * zero, and the bracket over the gap.
 */
function gauge(sc: Scene, parent: Element) {
  const sea = ground(sc, STAFF, parent)
  const { ghost, planted, staff, zero } = gaugeStaff(sc, sea.group)
  const arrow = sc.el(
    'path',
    {
      class: 'tk-ys-ink',
      d: `M1118 ${WATER - 4}V${WATER - GAP + 6}m-6 6l6 -6 6 6`,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-width': 2.5
    },
    sea.group
  )
  const bracket = gapBracket(sc, sea.group, 1180)
  sc.text(STAFF, 300, 'GAUGE', 'tk-label tk-mid tk-is-ink', {}, sea.group)
  const rings = ripples(sc, sea.group, STAFF, [SAID.misplaced, SAID.misplaced + 0.22, SAID.misplaced + 0.45])
  return {
    bracket,
    group: sea.group,
    paint(now: number, phase: number): void {
      const at = SAID.misplaced
      const drop = run(now, at - 0.65, 0.65, cubicIn)
      put(planted, 'transform', `translate(0 ${fx(-120 * (1 - drop))})`)
      show(planted, drop)
      put(zero, 'stroke-width', fx(through(now, at + 0.15, 0.5, [4, 9, 4], quadInOut)))
      const up = sprung(now, at + 0.35, 0.45, 0.9)
      const tilt = through(now, at + 0.35, 1.1, [0, -4, 3, -1.5, 0], quadInOut)
      put(staff, 'transform', `translate(0 ${fx(-GAP * up)}) rotate(${fx(tilt)} ${STAFF} 530)`)
      show(ghost, run(now, at + 0.35, 0.2, glide) * 0.7)
      show(arrow, through(now, at + 0.5, 0.9, [0, 1, 1, 0.5], EASE.out))
      put(arrow, 'transform', `translate(0 ${fx(8 * (1 - run(now, at + 0.5, 0.9)))})`)
      const marked = sprung(now, at + 0.8, 0.3, 0.5)
      if (now <= pulseAt(1)) stretched(bracket, 1, marked, 1184, WATER - GAP / 2)
      show(bracket, marked)
      rings(now)
      sea.paint(phase)
    }
  }
}

/**
 * The satellite's body in `craft`, with its struts, and its two wings, which
 * it returns.
 */
function winged(sc: Scene, craft: Element) {
  const body = sc.g({}, craft)
  sc.el('path', { class: 'tk-ys-ink', d: 'M1356 366h22M1402 366h22', 'stroke-width': 2 }, body)
  const wings = [1334, 1420].map(x =>
    sc.el('rect', { class: 'tk-ys-wing', height: 14, rx: 2, width: 26, x, y: 359 }, body)
  )
  sc.el('rect', { class: 'tk-ys-staff', height: 24, rx: 4, width: 28, x: 1376, y: 354 }, body)
  return wings
}

/**
 * The satellite's scene: a body and two wings that fly in on an arc, a beam
 * to the sea whose ping lands as the reading the gap above the water, and the
 * bracket over the gap.
 */
function satellite(sc: Scene, parent: Element) {
  const sea = ground(sc, SAT, parent)
  const craft = sc.g({ opacity: 0 }, sea.group)
  const wings = winged(sc, craft)
  const beam = sc.el('path', { class: 'tk-ys-water', d: '', 'stroke-width': 2 }, sea.group)
  const ping = sc.el(
    'circle',
    { class: 'tk-ys-fill', cx: SAT, cy: 382, opacity: 0, r: 6, style: '--ys:var(--tm-toronto)' },
    sea.group
  )
  const reading = sc.el(
    'path',
    { class: 'tk-ys-water', d: `M1356 ${WATER - GAP}H1424`, 'stroke-linecap': 'round', 'stroke-width': 4 },
    sea.group
  )
  const bracket = gapBracket(sc, sea.group, 1432)
  sc.text(SAT, 300, 'SWOT', 'tk-label tk-mid tk-is-ink', {}, sea.group)
  const rings = ripples(sc, sea.group, SAT, [SAID.biased + 0.7, SAID.biased + 0.92])
  return {
    bracket,
    group: sea.group,
    paint(now: number, phase: number): void {
      const at = SAID.biased
      const flight = run(now, at - 0.9, 1.1)
      put(
        craft,
        'transform',
        `translate(${fx(-300 * (1 - flight))} ${fx(-70 * (1 - flight))}) rotate(${fx(-14 * (1 - flight))})`
      )
      show(craft, flight)
      const open = run(now, at - 0.9, 1.3, EASE.inOut)
      wings.forEach((wing, k) => scaled(wing, 0.1 + 0.9 * open, 1, k ? 1420 : 1360, 366))
      put(beam, 'd', `M${SAT} 382V${fx(382 + (WATER - 382) * run(now, at, 0.4, glide))}`)
      show(beam, run(now, at, 0.1, glide))
      put(ping, 'cy', fx(382 + (WATER - GAP - 382) * run(now, at + 0.25, 0.45, quadIn)))
      put(ping, 'opacity', fx(through(now, at + 0.25, 0.45, [0, 1, 1, 0], quadIn)))
      const landed = sprung(now, at + 0.65, 0.3, 0.6)
      stretched(reading, landed, 1, SAT, WATER - GAP)
      show(reading, landed)
      const marked = sprung(now, at + 1, 0.3, 0.5)
      if (now <= pulseAt(2)) stretched(bracket, 1, marked, 1436, WATER - GAP / 2)
      show(bracket, marked)
      rings(now)
      sea.paint(phase)
    }
  }
}

/**
 * Both scenes and the bracket the bridge draws between the two readings, which
 * pulses with the others once the satellite is named, and a painter at `now`.
 */
export function scenes(sc: Scene, parent: Element, brace: { at: readonly [number, number]; node: SVGElement }) {
  const staff = gauge(sc, parent)
  const craft = satellite(sc, parent)
  const either = sc.text(1270, WATER + 8, 'or', 'tk-lede tk-mid', {}, parent)
  const pulsed = [
    [brace.node, ...brace.at],
    [staff.bracket, 1184, WATER - GAP / 2],
    [craft.bracket, 1436, WATER - GAP / 2]
  ] as const
  return {
    paint(now: number, from: number, until: number): void {
      const phase = (-Math.min(Math.max(now - from, 0), until - from) / 0.9) * 2 * Math.PI
      lift(staff.group, now, SAID.misplaced - 0.7, 10)
      lift(craft.group, now, SAID.biased - 0.9, 10)
      lift(either, now, SAID.from, 8)
      staff.paint(now, phase)
      craft.paint(now, phase)
      pulsed.forEach(([node, ox, oy], k) => {
        const beat = pulseAt(k)
        const size = through(now, beat, 0.7, [1, 1.18, 1], quadInOut).toFixed(3)
        if (now > beat || node === brace.node)
          put(node, 'transform', `translate(${fx(ox)} ${fx(oy)}) scale(${size}) translate(${fx(-ox)} ${fx(-oy)})`)
      })
    }
  }
}
