/**
 * Slide 2's motion, every part a function of the second of the take it is drawn
 * at, so a seek into a beat draws what playing through it draws: the eases, the
 * ways a mark comes in, and the tapered arrow the slide dimensions with.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { fx } from './motion.ts'
import { glide, inOut } from './opening-motion.ts'

/**
 * The second of the take each beat begins, the second the camera's ride ends,
 * and the second the take ends.
 */
export const TAKE = { ride: 47.92, starts: [0, 15.45, 24.1, 40.28], total: 46.66 }

/**
 * The second of the recording each beat's words begin and the last one ends,
 * counted from the slide's first word.
 */
const SPOKEN = [0, 14.93, 23.32, 39.01, 45.19]

/**
 * The second of speech at `t` seconds of the take, by which the sea and every
 * other idle motion run.
 */
export function spoken(t: number): number {
  const takes = [...TAKE.starts, TAKE.total]
  const beat = Math.max(
    0,
    TAKE.starts.findLastIndex(start => start <= t)
  )
  return lerp(SPOKEN[beat]!, SPOKEN[beat + 1]!, (t - takes[beat]!) / (takes[beat + 1]! - takes[beat]!))
}

/**
 * The second each spoken word's motion begins, a tenth ahead of the word.
 */
export const CUE = {
  crew: 43.04,
  dike: 37.9,
  every: 40.34,
  federal: 33.6,
  five: 23.17,
  hundreds: 25.59,
  january: 27.77,
  machias: 30.94,
  million: 21.4,
  noaa: 15.45,
  price: 19.8,
  sixteen: 11.97,
  thinning: 13.6,
  thirty: 31.8
} as const

const point = (x: number, y: number): string => `${fx(x)} ${fx(y)}`

/**
 * The outline of a shaft that swells from a hairline along the curve from
 * (`x1`, `y1`) through (`qx`, `qy`) to (`mx`, `my`).
 */
function swollen([x1, y1, qx, qy, mx, my]: readonly [number, number, number, number, number, number]): string {
  const left: string[] = []
  const right: string[] = []
  for (let i = 0; i <= 24; i++) {
    const t = i / 24
    const px = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * qx + t * t * mx
    const py = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * qy + t * t * my
    const dx = 2 * (1 - t) * (qx - x1) + 2 * t * (mx - qx)
    const dy = 2 * (1 - t) * (qy - y1) + 2 * t * (my - qy)
    const d = Math.hypot(dx, dy) || 1
    const w = 0.7 + 1.2 * t
    left.push(point(px - (dy / d) * w, py + (dx / d) * w))
    right.unshift(point(px + (dy / d) * w, py - (dx / d) * w))
  }
  return `M${left.join('L')}L${right.join('L')}Z`
}

export const out = (u: number, power = 2): number => 1 - (1 - clamp(u)) ** power

/**
 * How far a motion begun at `start` and `length` seconds long has come at `t`.
 */
export const run = (t: number, start: number, length = 0.48, ease: (u: number) => number = glide): number =>
  ease(clamp((t - start) / length))

/**
 * A damped spring's place `t - start` seconds after it is let go, which runs
 * past one by `bounce` and settles on it.
 */
export function spring(t: number, start: number, bounce = 0.18, length = 0.6): number {
  const at = t - start
  if (at <= 0) return 0
  if (at >= 2 * length) return 1
  const damping = 1 - bounce
  const speed = (2 * Math.PI) / length
  const swing = speed * Math.sqrt(1 - damping * damping)
  return (
    1 - Math.exp(-damping * speed * at) * (Math.cos(swing * at) + ((damping * speed) / swing) * Math.sin(swing * at))
  )
}

/**
 * The value `u` of the way through `stops`, each step between two of them
 * eased in and out.
 */
export function through(stops: readonly number[], u: number): number {
  const at = clamp(u) * (stops.length - 1)
  const from = Math.min(Math.floor(at), stops.length - 2)
  return stops[from]! + (stops[from + 1]! - stops[from]!) * inOut(at - from)
}

/**
 * A part at `amount` of its full opacity.
 */
export function fade(part: SVGElement, amount: number): void {
  part.style.opacity = String(Math.round(clamp(amount) * 1000) / 1000)
}

/**
 * A part shown at `amount` and set `dy` below its place.
 */
export function shift(part: SVGElement, amount: number, dy: number): void {
  fade(part, amount)
  part.style.transform = `translateY(${fx(dy)}px)`
}

/**
 * A part rising `dy` into place on a spring let go at `start`.
 */
export function rise(part: SVGElement, t: number, start: number, dy = 18): void {
  const p = spring(t, start)
  shift(part, p, dy * (1 - p))
}

/**
 * A part popping from `from` of its size on a spring let go at `start`.
 */
export function pop(part: SVGElement, t: number, start: number, from = 0.2): void {
  const p = spring(t, start, 0.3, 0.52)
  part.classList.add('tk-pop')
  fade(part, p)
  part.style.transform = `scale(${(from + (1 - from) * p).toFixed(3)})`
}

/**
 * A stroke drawn to `p` of its length, hidden until it starts.
 */
export function stroke(part: SVGElement, p: number): void {
  part.setAttribute('pathLength', '1')
  part.setAttribute('stroke-dasharray', '1')
  part.setAttribute('stroke-dashoffset', (1 - clamp(p)).toFixed(3))
  part.setAttribute('visibility', p > 0 ? 'visible' : 'hidden')
}

/**
 * A vee arrow from (`x1`, `y1`) through the control point (`qx`, `qy`) to
 * (`x2`, `y2`): a shaft swelling from a hairline, a slender head, and a dot at
 * its origin, or a bar across it where it measures a gap. `draw` shows the
 * shaft to a share of its length, through a mask it wears only while partly
 * drawn.
 */
export function vee(
  sc: Scene,
  parent: Element,
  [x1, y1, qx, qy, x2, y2]: readonly [number, number, number, number, number, number],
  size: number,
  base: 'bar' | 'dot'
): { draw: (p: number) => void; group: SVGGElement; head: SVGPathElement } {
  const group = sc.g({ class: 'tk-vee' }, parent)
  const angle = Math.atan2(y2 - qy, x2 - qx)
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)]
  const at = (k: number, w: number): string =>
    point(x2 - ux * size * k - uy * size * w, y2 - uy * size * k + ux * size * w)
  const [mx, my] = [x2 - ux * size * 0.62, y2 - uy * size * 0.62]
  const id = sc.id('vee')
  const x = Math.min(x1, qx, mx) - 12
  const y = Math.min(y1, qy, my) - 12
  const mask = node(
    'mask',
    {
      height: Math.max(y1, qy, my) + 12 - y,
      id,
      maskUnits: 'userSpaceOnUse',
      width: Math.max(x1, qx, mx) + 12 - x,
      x,
      y
    },
    sc.defs
  )
  const shaft = node('path', { class: 'tk-vee-mask', d: `M${x1} ${y1}Q${qx} ${qy} ${point(mx, my)}` }, mask)
  const swell = sc.el('path', { d: swollen([x1, y1, qx, qy, mx, my]) }, group)
  const across = Math.atan2(qy - y1, qx - x1) + Math.PI / 2
  const [ax, ay] = [9 * Math.cos(across), 9 * Math.sin(across)]
  if (base === 'dot') sc.el('circle', { cx: x1, cy: y1, r: 3.6 }, group)
  else sc.el('path', { class: 'tk-vee-bar', d: `M${point(x1 - ax, y1 - ay)}L${point(x1 + ax, y1 + ay)}` }, group)
  const d = `M${point(x2, y2)}Q${at(0.5, 0.16)} ${at(1.08, 0.46)}Q${at(0.86, 0.12)} ${point(mx, my)}Q${at(0.86, -0.12)} ${at(1.08, -0.46)}Q${at(0.5, -0.16)} ${point(x2, y2)}Z`
  const head = sc.el('path', { class: 'tk-vee-head', d }, group)
  const draw = (p: number): void => {
    stroke(shaft, p)
    swell.style.display = p > 0 ? '' : 'none'
    // The ease ends a hair short of 1, so the share is read to the places `stroke` writes.
    if (p > 0 && Math.round(p * 1000) < 1000) swell.setAttribute('mask', `url(#${id})`)
    else swell.removeAttribute('mask')
  }
  return { draw, group, head }
}
