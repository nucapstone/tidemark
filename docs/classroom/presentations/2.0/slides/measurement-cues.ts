/**
 * Slide 3's cues: each motion timed in seconds from the start of its beat, so a
 * frame at any point of the recording draws the same however the playhead
 * reached it, and the ways a part comes in.
 */
import { CURVE, clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { bezier } from '../../transition/geometry.ts'
import { RECORDING, TALKED } from './measurement-said.ts'
import { EASE, clock, steps } from './timeline.ts'

/**
 * How far a motion has come `t` seconds after it starts: none before, and all
 * of it once it is over.
 */
export type Motion = (t: number) => number

/**
 * The span a beat's clock is read over, past every motion on the slide.
 */
const MINUTE = 60

/**
 * The seconds reached on the slide's recording.
 */
const spoken = clock(RECORDING)

/**
 * Each of the take's beats as a move from the talk's second it opens at to the
 * one it ends at.
 */
const PACE = RECORDING.starts.map((from, beat) => {
  const length = (RECORDING.starts[beat + 1] ?? RECORDING.total) - from
  return [from, length, TALKED[beat + 1]!, EASE.line] as const
})

/**
 * Whether the scene follows the recorded talk, whose clock is the take's
 * second.
 */
export const recorded = (s: Scene): boolean => Math.abs(s.seconds() - spoken(s)) < 1e-3

/**
 * The seconds the slide's water has run: on the recorded talk, the talk's own
 * since the change into the slide ended.
 */
export const running = (s: Scene): number => (recorded(s) ? steps(s.seconds(), TALKED[0], PACE) : s.seconds())

/**
 * Seconds since `beat` began, and before it begins, earlier than any motion,
 * save on the recorded talk's clock, which counts down to the next beat while
 * the one before it plays, so a motion can start ahead of its beat. A beat at
 * rest stands at its end, which leads into nothing.
 */
export function since(s: Scene, beat: number): number {
  if (s.beat >= beat) return s.p(beat, MINUTE, 0, share => share) * MINUTE
  if (s.beat !== beat - 1) return -Infinity
  const left = spoken(s) - RECORDING.starts[beat]!
  return left < 0 && recorded(s) ? left : -Infinity
}

/**
 * The site's glide at a share `u` of the way, its Bézier solved for the share
 * of time.
 */
function glide(u: number): number {
  const [x1, y1, x2, y2] = CURVE
  let low = 0
  let high = 1
  for (let step = 0; step < 20; step++) {
    const mid = (low + high) / 2
    if (bezier(mid, 0, x1, x2, 1) < u) low = mid
    else high = mid
  }
  return bezier(low, 0, y1, y2, 1)
}

/**
 * A motion over `length` seconds along `curve`, the site's glide unless named.
 */
export const tween =
  (length: number, curve: (u: number) => number = glide): Motion =>
  t => {
    const u = clamp(t / length)
    return u === 0 || u === 1 ? u : curve(u)
  }

/**
 * A spring of `bounce` that would swing once in `period` seconds, run until it
 * stands within a thousandth of its end.
 */
export function spring(bounce: number, period: number): Motion {
  const natural = (2 * Math.PI) / period
  const damping = 1 - bounce
  const damped = natural * Math.sqrt(1 - damping ** 2)
  const skew = (damping * natural) / damped
  const rest = Math.log(1000) / (damping * natural)
  return t => {
    if (t <= 0) return 0
    if (t >= rest) return 1
    return 1 - Math.exp(-damping * natural * t) * (Math.cos(damped * t) + skew * Math.sin(damped * t))
  }
}

/**
 * The quadratic curve easing in and out.
 */
export const swing = (u: number): number => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2)

/**
 * A motion out to its end and back again over `length` seconds.
 */
export const hop =
  (length: number): Motion =>
  t => {
    const u = clamp(t / length)
    return u < 0.5 ? swing(2 * u) : 1 - swing(2 * u - 1)
  }

/**
 * Paints `paint` with how far `motion` has come, `delay` seconds into `beat`.
 */
export function cue(sc: Scene, beat: number, delay: number, motion: Motion, paint: (q: number) => void): void {
  sc.tick(s => paint(motion(since(s, beat) - delay)))
}

/**
 * `part` set to scale about the center of what it draws.
 */
export function centered<Part extends SVGElement>(part: Part): Part {
  part.style.transformBox = 'fill-box'
  part.style.transformOrigin = 'center'
  return part
}

/**
 * Fades `part` in.
 */
export function fade(sc: Scene, beat: number, delay: number, part: SVGElement, motion: Motion = tween(0.48)): void {
  cue(sc, beat, delay, motion, q => {
    part.style.opacity = q.toFixed(3)
  })
}

/**
 * Grows `part` in from `from` of its size, on a spring.
 */
export function pop(
  sc: Scene,
  beat: number,
  delay: number,
  part: SVGElement,
  from: number = 0.2,
  motion: Motion = spring(0.3, 0.52)
): void {
  centered(part)
  cue(sc, beat, delay, motion, q => {
    part.style.opacity = clamp(q).toFixed(3)
    part.style.transform = `scale(${lerp(from, 1, q).toFixed(3)})`
  })
}

/**
 * Raises `part` into place from `dy` below it, on a spring.
 */
export function rise(sc: Scene, beat: number, delay: number, part: SVGElement, dy = 10): void {
  cue(sc, beat, delay, spring(0.18, 0.6), q => {
    part.style.opacity = clamp(q).toFixed(3)
    part.style.transform = `translateY(${(dy * (1 - q)).toFixed(2)}px)`
  })
}

/**
 * Draws `part` along its length over `length` seconds.
 */
export function draw(sc: Scene, beat: number, delay: number, part: SVGElement, length = 0.9): void {
  part.setAttribute('pathLength', '1')
  cue(sc, beat, delay, tween(length), q => {
    part.style.opacity = q ? '1' : '0'
    part.style.strokeDasharray = q < 1 ? '1' : ''
    part.style.strokeDashoffset = q < 1 ? (1 - q).toFixed(4) : ''
  })
}
