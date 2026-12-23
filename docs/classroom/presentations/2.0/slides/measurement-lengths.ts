/**
 * The three lengths slide 3 reads off its cutaway: their dimensions, letters,
 * and arrowheads, and the radar's pings on the moving tide.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import * as cutaway from './cutaway.ts'
import * as cues from './measurement-cues.ts'
import { SAID } from './measurement-said.ts'

/**
 * A length the slide dimensions: the gauge's distance, SWOT's height, or the
 * survey's.
 */
export type Length = 'd' | 'h' | 'z'

/**
 * The draftsman's arrowhead's length and half width, and a witness tick's
 * half length.
 */
export const HEAD = { length: 16, tick: 11, width: 5.5 } as const

/**
 * A letter in the math face, its size and hue the sheet's.
 */
export const letter = (sc: Scene, x: number, y: number, value: string, cls: string, parent?: Element): SVGTextElement =>
  sc.text(x, y, value, `tk-math-l tk-letter-${value} ${cls}`, {}, parent)

/**
 * A slim filled head with its tip at (`x`, `y`), pointing back along `run`
 * units of x, its base notched.
 */
export const barb = (x: number, y: number, run: number): string =>
  `M${x} ${y}L${x + run} ${y - HEAD.width}Q${x + run * 0.78} ${y} ${x + run} ${y + HEAD.width}Z`

/**
 * A dimension's shaft from `y0` to `y1` at `x`, stopping short of its heads.
 */
function shaft(x: number, y0: number, y1: number): string {
  const k = Math.sign(y1 - y0) * HEAD.length * 0.7
  return `M${x} ${(y0 + k).toFixed(1)}V${(y1 - k).toFixed(1)}`
}

/**
 * A dimension's two slim filled arrowheads.
 */
function heads(x: number, y0: number, y1: number): string {
  const k = Math.sign(y1 - y0) * HEAD.length
  const one = (from: number, to: number): string => {
    const base = (from + to).toFixed(1)
    const notch = (from + to * 0.78).toFixed(1)
    return `M${x} ${from.toFixed(1)}L${x - HEAD.width} ${base}Q${x} ${notch} ${x + HEAD.width} ${base}Z`
  }
  return one(y0, k) + one(y1, -k)
}

/**
 * The witness tick across each end of a dimension.
 */
const ticks = (x: number, y0: number, y1: number): string =>
  `M${x - HEAD.tick} ${y0.toFixed(1)}H${x + HEAD.tick}M${x - HEAD.tick} ${y1.toFixed(1)}H${x + HEAD.tick}`

/**
 * When each length is dimensioned: its beat, the seconds of the recording at
 * which its shaft, its ends, and its letter come in, and how long the shaft
 * draws.
 */
const DIMENSIONED = {
  d: { beat: 0, ends: SAID.distance + 0.6, length: 0.9, letter: SAID.distance + 0.7, shaft: SAID.distance + 0.16 },
  h: { beat: 2, ends: SAID.h + 0.3, length: 0.9, letter: SAID.h + 0.4, shaft: SAID.h - 0.3 },
  z: { beat: 1, ends: SAID.survey + 0.4, length: 1, letter: SAID.survey + 0.4, shaft: SAID.survey - 0.3 }
} as const

/**
 * The radar's first sounding: the share of their strength the cone and pings
 * stand at before it, and how long they take to reach their full strength.
 */
const SOUNDING = { faint: 0.34, length: 0.04 } as const

/**
 * One length's dimension: its shaft, its heads and ticks, and its letter, set
 * between `y0` and `y1`.
 */
function dimension(sc: Scene, length: Length, parent: Element) {
  const x = cutaway.G.dim[length]
  const when = DIMENSIONED[length]
  const group = sc.g({}, parent)
  const pole = cues.centered(sc.el('path', { class: `tk-dim tk-stroke-${length}` }, group))
  const tick = sc.el('path', { class: `tk-dim tk-dim-tick tk-stroke-${length}` }, group)
  const tip = cues.centered(sc.el('path', { class: `tk-fill-${length}` }, group))
  const level = sc.g({}, group)
  const mark = sc.g({}, level)
  letter(
    sc,
    length === 'z' ? x + 28 : x - 24,
    18,
    length,
    `tk-halo tk-dim-letter ${length === 'z' ? '' : 'tk-end'}`,
    mark
  )
  cues.draw(sc, when.beat, cues.into(when.beat, when.shaft), pole, when.length)
  cues.fade(sc, when.beat, cues.into(when.beat, when.ends), tip, cues.tween(0.3))
  cues.fade(sc, when.beat, cues.into(when.beat, when.ends), tick, cues.tween(0.3))
  cues.pop(sc, when.beat, cues.into(when.beat, when.letter), mark, 0.3)
  const set = (y0: number, y1: number, middle: number = (y0 + y1) / 2): void => {
    pole.setAttribute('d', shaft(x, y0, y1))
    tip.setAttribute('d', heads(x, y0, y1))
    tick.setAttribute('d', ticks(x, y0, y1))
    level.setAttribute('transform', `translate(0 ${middle.toFixed(1)})`)
  }
  return { pole, set, tip }
}

/**
 * The three dimensions, the gauge's inside `stack`, which slides onto the
 * satellite's on the fourth beat after both swell as they are added, and the
 * survey's set once.
 */
export function dimensions(sc: Scene) {
  const dims = sc.g()
  const stack = sc.g({}, dims)
  const d = dimension(sc, 'd', stack)
  const h = dimension(sc, 'h', dims)
  dimension(sc, 'z', dims).set(cutaway.G.datum, cutaway.G.sensor.y, (cutaway.G.sensor.y + cutaway.G.surf) / 2)
  cues.cue(sc, 3, cues.into(3, SAID.equals - 0.3), cues.spring(0.25, 1), q => {
    stack.setAttribute('transform', `translate(${((cutaway.G.dim.h - cutaway.G.dim.d) * q).toFixed(1)} 0)`)
  })
  for (const [index, part] of [d.pole, d.tip, h.pole, h.tip].entries())
    cues.cue(sc, 3, cues.into(3, SAID.plus) + 0.14 * index, cues.hop(0.8), q => {
      part.style.transform = `scale(${(1 + 0.06 * q).toFixed(4)})`
    })
  return { dimD: d.set, dimH: h.set }
}

/**
 * The radar's cone, its three pings, and the ripples they make on the water,
 * with the line out to the survey's column.
 */
export function radar(sc: Scene) {
  const { x, y } = cutaway.G.sensor
  const ext = sc.el('path', { class: 'tk-line tk-line-ext', d: `M${x + 18} ${y}H${cutaway.G.dim.z + 14}` })
  cues.draw(sc, 0, cues.into(0, SAID.distance), ext)
  const cone = sc.el('path', { class: 'tk-cone' })
  const pings = [0, 1, 2].map(() => sc.el('path', { class: 'tk-ping' }))
  const ripples = [0, 1, 2].map(() => sc.el('ellipse', { class: 'tk-ripple' }))
  for (const part of [cone, ...pings])
    cues.cue(sc, 0, cues.into(0, SAID.down), cues.tween(SOUNDING.length), q => {
      part.style.opacity = lerp(SOUNDING.faint, 1, q).toFixed(3)
    })
  for (const ripple of ripples) cues.fade(sc, 0, cues.into(0, SAID.down + 0.5), ripple, cues.tween(0.3))
  return { cone, pings, ripples }
}

/**
 * The cone's half width at `q` of the way down.
 */
const half = (q: number): number => 6 + 16 * q

/**
 * One ping `q` of the way down the radar's cone, and the ripple it makes.
 */
function pulse(parts: { ping: SVGElement; ripple: SVGElement }, q: number, top: number, bottom: number): void {
  const { ping, ripple } = parts
  const w = half(q) - 2
  const y = top + q * (bottom - 5 - top)
  const [left, right] = [cutaway.G.sensor.x - w, cutaway.G.sensor.x + w].map(x => `${x.toFixed(1)} ${y.toFixed(1)}`)
  ping.setAttribute('d', `M${left}Q${cutaway.G.sensor.x} ${(y + 4 + 6 * q).toFixed(1)} ${right}`)
  ping.style.strokeOpacity = (clamp(q / 0.12) * (1 - q) ** 0.6).toFixed(3)
  const rx = 8 + 26 * q
  ripple.setAttribute('cx', String(cutaway.G.sensor.x))
  ripple.setAttribute('cy', bottom.toFixed(1))
  ripple.setAttribute('rx', rx.toFixed(1))
  ripple.setAttribute('ry', (rx * 0.2).toFixed(1))
  ripple.style.strokeOpacity = (0.7 * (1 - q) ** 1.5).toFixed(3)
}

/**
 * The moving parts of the cutaway the tide acts on.
 */
export interface Tide {
  cone: SVGElement
  dimD: (y0: number, y1: number) => void
  dimH: (y0: number, y1: number) => void
  light: SVGElement
  pings: SVGElement[]
  ripples: SVGElement[]
  surf: SVGElement
  water: SVGElement
}

/**
 * The water, its dimensions, and the radar's pings at `sec` seconds into the
 * slide: the level rising and falling a tenth of the gauge's reach.
 */
export function flowTide(tide: Tide, sec: number): void {
  const phase = sec * 1.3
  const level = cutaway.G.surf + (cutaway.G.surf - cutaway.G.sensor.y) * 0.1 * Math.sin(sec * 0.42)
  tide.water.setAttribute('d', `${cutaway.crest(-20, 1620, level, phase)}L1620 ${cutaway.G.bed}L-20 ${cutaway.G.bed}Z`)
  tide.surf.setAttribute('d', cutaway.crest(-20, 1620, level, phase))
  tide.dimD(cutaway.G.sensor.y, cutaway.surface(cutaway.G.dim.d, level, phase))
  tide.dimH(cutaway.G.datum, cutaway.surface(cutaway.G.dim.h, level, phase))
  const bottom = cutaway.surface(cutaway.G.sensor.x, level, phase)
  const top = cutaway.G.sensor.y + 6
  const side = (sign: number): string =>
    `M${cutaway.G.sensor.x + sign * half(0)} ${top}L${cutaway.G.sensor.x + sign * half(1)} ${(bottom - 5).toFixed(1)}`
  tide.cone.setAttribute('d', side(-1) + side(1))
  tide.pings.forEach((ping, index) =>
    pulse({ ping, ripple: tide.ripples[index]! }, (sec / 1.6 + index / 3) % 1, top, bottom)
  )
  tide.light.style.opacity = (0.45 + 0.55 * clamp(1 - (((sec / 1.6) % (1 / 3)) * 3) / 0.4)).toFixed(3)
}
