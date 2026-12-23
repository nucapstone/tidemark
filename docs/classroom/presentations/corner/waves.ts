/**
 * The geometry of one wave printed from the portrait's rim: where on the rim it
 * starts, the band it traces as it travels, and how far it reaches.
 */
import { clamp, cubicOut, lerp } from '@tidemark/kit/drawing'

import { H, SPOT, W } from '../stage/schemas.ts'

export const UNITS = SPOT.r / 54.3

/**
 * Waves open between 198 and 372 degrees, clear of the stamp and stage foot.
 * The rim's stroke extends 1.5 units past its center line. A wave travels
 * at about 70 units a second, keeping four units clear of the stage edges.
 */
const RAD = Math.PI / 180
const REACH = (58 + 3.35 / 2) * UNITS * 2.25
export const WAVE = {
  fan: 26,
  oldest: 1.5,
  pool: 24,
  print: 0.3,
  rim: SPOT.r + 2.5,
  speed: 70,
  steps: 28
} as const

/**
 * The angle on the rim where the wave starts. Similar tones fan out instead
 * of piling up at one point. Each tip has at least 34 degrees to open into.
 */
export function angleOf(tone: number, last: number): number {
  const angle = lerp(232, 338, tone)
  if (Math.abs(angle - last) >= WAVE.fan) return angle
  const step = angle >= last ? WAVE.fan : -WAVE.fan
  const next = last + step
  return next < 232 || next > 338 ? last - step : next
}

/**
 * One wave. A low tone gives it a long, flat front over the upper left of
 * the portrait. A bright tone gives it a tighter curve toward the right.
 */
export function emptyWave() {
  return {
    alpha: 0,
    born: -10,
    dx: 0,
    dy: 0,
    end: 0,
    inner: new Float64Array((WAVE.steps + 1) * 2),
    level: new Float32Array(WAVE.steps / 2 + 1),
    life: 0,
    printed: 0,
    span: 0,
    start: 0,
    stretch: 0,
    thick: 0,
    tone: 0
  }
}

export type Wave = ReturnType<typeof emptyWave>

/**
 * At its onset a wave hugs the rim, its level setting how strong it prints and
 * its loudness, from zero to one, its thickness and reach. Shorten the arc
 * where a stretched tip would pass the stamp.
 */
export function begin(w: Wave, t: number, angle: number, tone: number, level: number, loud: number): void {
  w.born = t
  w.alpha = 0.3 + 0.5 * level
  w.tone = Math.round(10 * tone)
  w.dx = Math.cos(angle * RAD)
  w.dy = Math.sin(angle * RAD)
  w.stretch = lerp(1.3, 0.85, tone)
  w.printed = 0
  w.level.fill(0)
  w.thick = lerp(1.2, 11, loud ** 1.2)
  w.start = WAVE.rim + w.thick / 2
  const room = Math.min(angle - 198, 372 - angle) * RAD
  const span = ((lerp(130, 84, tone) + 24 * loud) * RAD) / 2
  w.span = Math.min(span, Math.atan2(Math.sin(room), Math.max(1, w.stretch) * Math.cos(room)))
  w.end = limit(w, w.start + lerp(28, 115, loud))
  w.life = Math.max(0.3, (w.end - w.start) / WAVE.speed)
}

/**
 * Traces the outer edge from tip to tip and the inner edge back. The
 * band opens over 180 ms, slowing a little as it travels out and fades.
 */
export function draw(w: Wave, ctx: CanvasRenderingContext2D, age: number, share: number): void {
  const radius = lerp(w.start, w.end, share * (1.15 - 0.15 * share))
  const stretch = lerp(1, w.stretch, share)
  const span = w.span * (0.3 + 0.7 * cubicOut(age / 0.18))
  const last = Math.floor((clamp(age / WAVE.print) * WAVE.steps) / 2)
  ctx.beginPath()
  for (let j = 0; j <= WAVE.steps; j++) {
    const u = (2 * j) / WAVE.steps - 1
    const f = u * span
    const k = Math.abs(j - WAVE.steps / 2)
    const level = k <= last ? w.level[k]! : 0
    const thick = w.thick * Math.cos((u * Math.PI) / 2) ** 0.7 * (0.5 + 0.5 * level)
    const c = Math.cos(f)
    const s = Math.sin(f) * stretch
    const x = c * w.dx - s * w.dy
    const y = c * w.dy + s * w.dx
    const out = radius + thick / 2
    const into = radius - thick / 2
    if (j === 0) ctx.moveTo(out * x, out * y)
    else ctx.lineTo(out * x, out * y)
    w.inner[j * 2] = into * x
    w.inner[j * 2 + 1] = into * y
  }
  for (let j = WAVE.steps; j >= 0; j--) ctx.lineTo(w.inner[j * 2]!, w.inner[j * 2 + 1]!)
  ctx.fill('evenodd')
}

/**
 * Prints the syllable from the center out to either tip over 300 ms.
 */
export function imprint(w: Wave, age: number, level: number): void {
  const end = Math.floor((clamp(age / WAVE.print) * WAVE.steps) / 2)
  while (w.printed <= end) w.level[w.printed++] = clamp(level / 0.9)
}

/**
 * Limits travel so the stretched front stays clear of both stage edges.
 */
function limit(w: Wave, end: number): number {
  for (let j = 0; j <= WAVE.steps; j++) {
    const f = ((2 * j) / WAVE.steps - 1) * w.span
    const c = Math.cos(f)
    const s = Math.sin(f) * w.stretch
    const x = c * w.dx - s * w.dy
    const y = c * w.dy + s * w.dx
    end = Math.min(end, (REACH - w.thick / 2) / Math.hypot(x, y))
    if (x > 0) end = Math.min(end, (W - 4 - SPOT.cx - w.thick / 2) / x)
    if (y > 0) end = Math.min(end, (H - 4 - SPOT.cy - w.thick / 2) / y)
  }
  return Math.max(w.start, end)
}

/**
 * A recorded wave as the talk's data holds it: the second it is born, its angle
 * on the rim and half span in degrees, its thickness and reach in stage units,
 * its stretch, its tone from 0 to 10, its light, and its level at 0, 0.1, 0.2,
 * and 0.3 s as one digit each.
 */
export type Row = readonly number[]

/** The wave a row holds, printed whole. */
export function printed(row: Row): Wave {
  const [born, angle, span, thick, reach, stretch, tone, light, levels] = row as number[]
  const w = emptyWave()
  w.born = born!
  w.dx = Math.cos(angle! * RAD)
  w.dy = Math.sin(angle! * RAD)
  w.span = span! * RAD
  w.thick = thick!
  w.start = WAVE.rim + thick! / 2
  w.end = Math.max(w.start, reach!)
  w.life = Math.max(0.3, (w.end - w.start) / WAVE.speed)
  w.stretch = stretch!
  w.tone = tone!
  w.alpha = light!
  const digits = [0, 1, 2, 3].map(i => (Math.floor(levels! / 10 ** (3 - i)) % 10) / 9)
  w.level.forEach((_, k) => {
    const at = (3 * k) / (w.level.length - 1)
    const i = Math.min(2, Math.floor(at))
    w.level[k] = lerp(digits[i]!, digits[i + 1]!, at - i)
  })
  w.printed = w.level.length
  return w
}
