/**
 * The engineer's cutaway slide 3 draws on its blueprint ground: the pier in
 * wood over the seabed, the radar gauge on its arm, the tide moving through
 * it, and the dimensions of the three lengths read off it.
 */
import { clamp, smoothstep } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'

/**
 * A length the slide dimensions: the gauge's distance, SWOT's height, or the
 * survey's.
 */
export type Length = 'd' | 'h' | 'z'

/**
 * The cutaway's geometry: the deck and its piles, the sensor's column and its
 * mouth, the water's mean level, the datum, the seabed, the column each length
 * is dimensioned at, and the equation's row.
 */
export const G = {
  bed: 620,
  craft: 184,
  datum: 582,
  deck: [520, 800],
  deckY: 212,
  dim: { d: 912, h: 952, z: 992 },
  eq: { x: [112, 204, 296, 392, 484], y: 840 },
  piles: [552, 652, 752],
  sensor: { x: 836, y: 256 },
  surf: 428
} as const
/**
 * The draftsman's arrowhead's length and half width, and a witness tick's
 * half length.
 */
export const HEAD = { length: 16, tick: 11, width: 5.5 } as const

export const ease = (u: number): number => smoothstep(clamp(u))

/**
 * A letter in the math face, its size and hue the sheet's.
 */
export const letter = (sc: Scene, x: number, y: number, value: string, cls: string, parent?: Element): SVGTextElement =>
  sc.text(x, y, value, `tk-math-l tk-letter tk-letter-${value} ${cls}`, {}, parent)

/**
 * A dimension's shaft from `y0` to `y1` at `x`, stopping short of its heads.
 */
export function shaft(x: number, y0: number, y1: number): string {
  const k = Math.sign(y1 - y0) * HEAD.length * 0.7
  return `M${x} ${(y0 + k).toFixed(1)}V${(y1 - k).toFixed(1)}`
}

/**
 * A dimension's two slim filled arrowheads.
 */
function heads(x: number, y0: number, y1: number): string {
  const k = Math.sign(y1 - y0) * HEAD.length
  const one = (from: number, to: number): string =>
    `M${x} ${from.toFixed(1)}L${x - HEAD.width} ${(from + to).toFixed(1)}Q${x} ${(from + to * 0.78).toFixed(1)} ${x + HEAD.width} ${(from + to).toFixed(1)}Z`
  return one(y0, k) + one(y1, -k)
}

/**
 * The witness tick across each end of a dimension.
 */
const ticks = (x: number, y0: number, y1: number): string =>
  `M${x - HEAD.tick} ${y0.toFixed(1)}H${x + HEAD.tick}M${x - HEAD.tick} ${y1.toFixed(1)}H${x + HEAD.tick}`

/**
 * The water's surface at `x`, its level moved by the tide and its crests by
 * the phase `phase`.
 */
const surface = (x: number, level: number, phase: number): number =>
  level + 4 * Math.sin((x / 170) * 2 * Math.PI + phase) + 1.4 * Math.sin((x / 170) * 15.1 - phase * 1.7)

/**
 * The crest from `from` to `to`.
 */
function crest(from: number, to: number, level: number, phase: number): string {
  let d = ''
  for (let x = from; x <= to + 12; x += 12)
    d += `${d ? 'L' : 'M'}${Math.min(x, to)} ${surface(Math.min(x, to), level, phase).toFixed(1)}`
  return d
}

/**
 * The blueprint's grid across the whole stage, a minor line every 20 and a
 * major every 100.
 */
export function grid(sc: Scene): void {
  let minor = ''
  let major = ''
  for (let x = 0; x <= 1600; x += 20) {
    if (x % 100) minor += `M${x} 0V900`
    else major += `M${x} 0V900`
  }
  for (let y = 0; y <= 900; y += 20) {
    if (y % 100) minor += `M0 ${y}H1600`
    else major += `M0 ${y}H1600`
  }
  sc.el('path', { class: 'tk-blue tk-blue-minor', d: minor })
  sc.el('path', { class: 'tk-blue tk-blue-major', d: major })
}

/**
 * The pier in wood, the water over it, and the seabed, datum, and drawn lines
 * of its construction, each drawn along its length on the first beat.
 */
export function pier(sc: Scene): { surf: SVGPathElement; water: SVGPathElement } {
  const { bed, datum, deck, deckY, piles, sensor, surf } = G
  const reach = (surf - sensor.y) * 0.1 + 6
  const wood = sc.at(0, sc.g(), 'fade')
  sc.el('rect', { class: 'tk-wood', height: 22, width: deck[1] - deck[0], x: deck[0], y: deckY }, wood)
  for (const x of piles) {
    sc.el('rect', { class: 'tk-wood', height: bed + 16 - deckY - 22, width: 16, x, y: deckY + 22 }, wood)
    sc.el('rect', { class: 'tk-wet', height: 2 * reach, width: 16, x, y: surf - reach }, wood)
    sc.el('path', { class: 'tk-growth', d: `M${x} ${bed + 16}V${surf + reach + 2}H${x + 16}V${bed + 16}Z` }, wood)
  }
  const water = sc.at(0, sc.el('path', { class: 'tk-water' }), 'fade')
  let hatch = ''
  for (let x = 16; x <= 1616; x += 22) hatch += `M${x} ${bed}l-16 22`
  sc.at(0, sc.el('path', { class: 'tk-line', d: `M0 ${bed}H1600` }), 'draw')
  sc.at(0, sc.el('path', { class: 'tk-line tk-line-thin', d: hatch }), 'draw')
  sc.at(0, sc.el('path', { class: 'tk-line tk-line-datum', d: `M0 ${datum}H1600` }), 'draw')
  sc.at(1, sc.text(96, datum - 16, 'NAVD 88', 'tk-label-ink tk-label-wide tk-halo'), 'rise')
  const braceTop = deckY + 40
  const braceEnd = Math.min(surf - 40, deckY + 200)
  let braces = ''
  for (let i = 0; i < piles.length - 1; i++) {
    const a = piles[i]! + 16
    const b = piles[i + 1]!
    braces += `M${a} ${braceTop}L${b} ${braceEnd}M${b} ${braceTop}L${a} ${braceEnd}`
  }
  const armY = deckY + 11
  sc.at(
    0,
    sc.el('path', { class: 'tk-line tk-line-wood', d: `M${deck[0]} ${deckY}H${deck[1]}V${deckY + 22}H${deck[0]}Z` }),
    'draw'
  )
  sc.at(
    0,
    sc.el('path', {
      class: 'tk-line tk-line-wood',
      d: piles.map(x => `M${x} ${deckY + 22}V${bed + 16}M${x + 16} ${deckY + 22}V${bed + 16}`).join('')
    }),
    'draw'
  )
  sc.at(0, sc.el('path', { class: 'tk-line tk-line-thin tk-line-wood', d: braces }), 'draw')
  sc.at(
    0,
    sc.el('path', { class: 'tk-line', d: `M${deck[1]} ${armY}H${sensor.x + 18}M${sensor.x} ${armY}V${sensor.y - 26}` }),
    'draw'
  )
  return { surf: sc.at(0, sc.el('path', { class: 'tk-line tk-line-surface' }), 'fade'), water }
}

/**
 * The radar gauge on its arm, a clamp, a housing with a status light, and a
 * flared horn whose mouth stands at the sensor's level.
 */
export function gauge(sc: Scene): SVGCircleElement {
  const { x, y } = G.sensor
  const group = sc.at(0, sc.g(), 'grow')
  sc.el('rect', { class: 'tk-ink-fill', height: 12, rx: 2.5, width: 14, x: x - 7, y: G.deckY + 5 }, group)
  sc.el('rect', { class: 'tk-gauge', height: 19, rx: 6, width: 34, x: x - 17, y: y - 31 }, group)
  const light = sc.el('circle', { class: 'tk-light', cx: x + 9.5, cy: y - 22, r: 2.6 }, group)
  sc.el(
    'path',
    { class: 'tk-gauge', d: `M${x - 7} ${y - 12}H${x + 7}L${x + 13} ${y - 1}Q${x} ${y + 2.5} ${x - 13} ${y - 1}Z` },
    group
  )
  return light
}

/**
 * One length's dimension: its shaft, its heads and ticks, and its letter, set
 * between `y0` and `y1` with the letter at `at`.
 */
function dimension(sc: Scene, length: Length, beat: number, parent: Element): (y0: number, y1: number) => void {
  const x = G.dim[length]
  const group = sc.g({}, parent)
  const pole = sc.at(beat, sc.el('path', { class: `tk-dim tk-stroke-${length}` }, group), 'draw')
  const ends = sc.at(beat, sc.g({}, group), 'fade')
  const tip = sc.el('path', { class: `tk-fill-${length}` }, ends)
  const tick = sc.el('path', { class: `tk-dim tk-dim-tick tk-stroke-${length}` }, ends)
  const mark = sc.at(beat, sc.g({}, group), 'grow')
  const name = letter(
    sc,
    length === 'z' ? x + 28 : x - 24,
    18,
    length,
    `tk-halo tk-dim-letter ${length === 'z' ? '' : 'tk-end'}`,
    mark
  )
  return (y0, y1) => {
    pole.setAttribute('d', shaft(x, y0, y1))
    tip.setAttribute('d', heads(x, y0, y1))
    tick.setAttribute('d', ticks(x, y0, y1))
    name.setAttribute('y', ((y0 + y1) / 2 + 18).toFixed(1))
  }
}

/**
 * The three dimensions, the gauge's and the satellite's inside `stack`, which
 * slides across on the third beat, and the survey's set once.
 */
export function dimensions(sc: Scene) {
  const dims = sc.g()
  const stack = sc.g({}, dims)
  const dimD = dimension(sc, 'd', 0, stack)
  const dimH = dimension(sc, 'h', 2, dims)
  dimension(sc, 'z', 1, dims)(G.datum, G.sensor.y)
  return { dimD, dimH, stack }
}

/**
 * The radar's cone, its three pings, and the ripples they make on the water,
 * with the line out to the survey's column.
 */
export function radar(sc: Scene) {
  sc.at(
    0,
    sc.el('path', {
      class: 'tk-line tk-line-thin tk-line-ext',
      d: `M${G.sensor.x + 18} ${G.sensor.y}H${G.dim.z + 14}`
    }),
    'draw'
  )
  const cone = sc.at(0, sc.el('path', { class: 'tk-cone' }), 'fade')
  const pings = [0, 1, 2].map(() => sc.at(0, sc.el('path', { class: 'tk-ping' }), 'fade'))
  const ripples = [0, 1, 2].map(() => sc.at(0, sc.el('ellipse', { class: 'tk-ripple' }), 'fade'))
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
  ping.setAttribute(
    'd',
    `M${(G.sensor.x - w).toFixed(1)} ${y.toFixed(1)}Q${G.sensor.x} ${(y + 4 + 6 * q).toFixed(1)} ${(G.sensor.x + w).toFixed(1)} ${y.toFixed(1)}`
  )
  ping.style.strokeOpacity = (clamp(q / 0.12) * (1 - q) ** 0.6).toFixed(3)
  const rx = 8 + 26 * q
  ripple.setAttribute('cx', String(G.sensor.x))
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
  const level = G.surf + (G.surf - G.sensor.y) * 0.1 * Math.sin(sec * 0.42)
  tide.water.setAttribute('d', `${crest(-20, 1620, level, phase)}L1620 ${G.bed}L-20 ${G.bed}Z`)
  tide.surf.setAttribute('d', crest(-20, 1620, level, phase))
  tide.dimD(G.sensor.y, surface(G.dim.d, level, phase))
  tide.dimH(G.datum, surface(G.dim.h, level, phase))
  const bottom = surface(G.sensor.x, level, phase)
  const top = G.sensor.y + 6
  tide.cone.setAttribute(
    'd',
    `M${G.sensor.x - half(0)} ${top}L${G.sensor.x - half(1)} ${(bottom - 5).toFixed(1)}M${G.sensor.x + half(0)} ${top}L${G.sensor.x + half(1)} ${(bottom - 5).toFixed(1)}`
  )
  tide.pings.forEach((ping, index) =>
    pulse({ ping, ripple: tide.ripples[index]! }, (sec / 1.6 + index / 3) % 1, top, bottom)
  )
  tide.light.style.opacity = (0.45 + 0.55 * clamp(1 - (((sec / 1.6) % (1 / 3)) * 3) / 0.4)).toFixed(3)
}
