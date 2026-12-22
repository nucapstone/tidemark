/**
 * The engineer's cutaway slide 3 draws on its blueprint ground: the pier in
 * wood over the seabed, the radar gauge on its arm, the tide moving through
 * it, and the dimensions of the three lengths read off it. Every part that
 * moves is timed in seconds from the start of its beat, so a frame at any
 * point of the recording draws the same however the playhead reached it.
 */
import { CURVE, clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { bezier }    from '../../transition/geometry.ts'
import { RECORDING } from './measurement-said.ts'
import { clock }     from './timeline.ts'

/**
 * A length the slide dimensions: the gauge's distance, SWOT's height, or the
 * survey's.
 */
export type Length = 'd' | 'h' | 'z'

/**
 * How far a motion has come `t` seconds after it starts: none before, and all
 * of it once it is over.
 */
export type Motion = (t: number) => number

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
/**
 * The span a beat's clock is read over, past every motion on the slide.
 */
const MINUTE = 60
/**
 * The seconds reached on the slide's recording.
 */
const spoken = clock(RECORDING)

/**
 * Seconds since `beat` began, and before it begins, earlier than any motion,
 * save on the recorded talk's clock, which counts down to the next beat while
 * the one before it plays, so a motion can start ahead of its beat. A beat at
 * rest stands at its end, which leads into nothing.
 */
export function since(s: Scene, beat: number): number {
  if (s.beat >= beat) return s.p(beat, MINUTE, 0, share => share) * MINUTE
  if (s.beat !== beat - 1) return -Infinity
  const now = spoken(s)
  const left = now - RECORDING.starts[beat]!
  return left < 0 && Math.abs(s.seconds() - now) < 1e-3 ? left : -Infinity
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

/**
 * A letter in the math face, its size and hue the sheet's.
 */
export const letter = (sc: Scene, x: number, y: number, value: string, cls: string, parent?: Element): SVGTextElement =>
  sc.text(x, y, value, `tk-math-l tk-letter tk-letter-${value} ${cls}`, {}, parent)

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
 * The water's surface at `x`, its level moved by the tide and its crests by
 * the phase `phase`.
 */
const surface = (x: number, level: number, phase: number): number =>
  level + 4 * Math.sin((x / 170) * 6.283 + phase) + 1.4 * Math.sin((x / 170) * 15.1 - phase * 1.7)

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
 * The pier's wood: its deck, and each pile banded wet through the tide's reach
 * and grown over beneath it.
 */
function timber(sc: Scene): void {
  const { bed, deck, deckY, piles, sensor, surf } = G
  const reach = (surf - sensor.y) * 0.1 + 6
  const low = surf + reach
  const foot = bed + 16
  const wood = sc.g()
  sc.el('rect', { class: 'tk-wood', height: 22, width: deck[1] - deck[0], x: deck[0], y: deckY }, wood)
  for (const x of piles) {
    sc.el('rect', { class: 'tk-wood', height: foot - deckY - 22, width: 16, x, y: deckY + 22 }, wood)
    sc.el('rect', { class: 'tk-wet', height: 2 * reach, width: 16, x, y: surf - reach }, wood)
    let weed = `M${x} ${foot}V${low + 2}`
    let spots = ''
    for (let k = 0; k < 5; k++) {
      weed += `L${x + 4 * k} ${(low - 3 + (5 * ((k * 7 + x) % 3)) / 2).toFixed(1)}`
      spots += `M${x + 3 + ((k * 5 + x) % 11)} ${(low - 8 - k * 5).toFixed(1)}h1.6`
    }
    sc.el('path', { class: 'tk-growth', d: `${weed}V${foot}Z` }, wood)
    sc.el('path', { class: 'tk-spots', d: spots }, wood)
  }
  fade(sc, 0, 0.9, wood, tween(1.4))
}

/**
 * The datum's dash-dot line, drawn along its length by a clip that widens,
 * since drawing it by its own dashes would leave it solid, with its name and
 * the swell it gives as the name is said.
 */
function datumLine(sc: Scene): void {
  const { datum } = G
  const id = sc.id('datum')
  const reveal = sc.el('rect', { height: 20, width: 0, x: 0, y: datum - 10 }, sc.el('clipPath', { id }, sc.defs))
  const line = centered(
    sc.el('path', { class: 'tk-line tk-line-datum', 'clip-path': `url(#${id})`, d: `M0 ${datum}H1600` })
  )
  cue(sc, 0, 0.24, tween(1.6), q => reveal.setAttribute('width', (1600 * q).toFixed(1)))
  cue(sc, 1, 3.6, hop(0.7), q => {
    line.style.transform = `scale(${(1 + 0.02 * q).toFixed(4)})`
  })
}

/**
 * The pier in wood, the water over it, and the seabed, datum, and drawn lines
 * of its construction, each drawn along its length on the first beat.
 */
export function pier(sc: Scene): { surf: SVGPathElement; water: SVGPathElement } {
  const { bed, datum, deck, deckY, piles, sensor, surf } = G
  const line = (d: string, cls: string, delay: number, length = 1.3): void =>
    draw(sc, 0, delay, sc.el('path', { class: `tk-line ${cls}`, d }), length)
  timber(sc)
  const water = sc.el('path', { class: 'tk-water' })
  fade(sc, 0, 0.5, water, tween(1.2))
  let hatch = ''
  for (let x = 16; x <= 1616; x += 22) hatch += `M${x} ${bed}l-16 22`
  line(`M0 ${bed}H1600`, 'tk-line-bed', 0, 1.6)
  line(hatch, 'tk-line-hatch', 0.12, 1.6)
  datumLine(sc)
  rise(sc, 1, 3, sc.text(96, datum - 16, 'NAVD 88', 'tk-label-ink tk-label-wide tk-halo'))
  line(`M${deck[0]} ${deckY}H${deck[1]}V${deckY + 22}H${deck[0]}Z`, 'tk-line-wood tk-line-deck', 0.3)
  piles.forEach((x, index) => {
    const sides = `M${x} ${deckY + 22}V${bed + 16}M${x + 16} ${deckY + 22}V${bed + 16}`
    line(sides, 'tk-line-wood tk-line-pile', 0.44 + 0.14 * index)
  })
  const braceTop = deckY + 40
  const braceEnd = Math.min(surf - 40, deckY + 200)
  let braces = ''
  for (let i = 0; i < piles.length - 1; i++) {
    const a = piles[i]! + 16
    const b = piles[i + 1]!
    braces += `M${a} ${braceTop}L${b} ${braceEnd}M${b} ${braceTop}L${a} ${braceEnd}`
  }
  line(braces, 'tk-line-wood tk-line-brace', 0.86)
  const armY = deckY + 11
  line(`M${deck[1]} ${armY}H${sensor.x + 18}M${sensor.x} ${armY}V${sensor.y - 26}`, '', 1)
  const crestLine = sc.el('path', { class: 'tk-line tk-line-surface' })
  fade(sc, 0, 0.5, crestLine, tween(1.2))
  return { surf: crestLine, water }
}

/**
 * The radar gauge on its arm, a clamp, a housing with a status light, and a
 * flared horn whose mouth stands at the sensor's level.
 */
export function gauge(sc: Scene): SVGCircleElement {
  const { x, y } = G.sensor
  const group = sc.g()
  sc.el('rect', { class: 'tk-ink-fill', height: 12, rx: 2.5, width: 14, x: x - 7, y: G.deckY + 5 }, group)
  sc.el('rect', { class: 'tk-gauge', height: 19, rx: 6, width: 34, x: x - 17, y: y - 31 }, group)
  sc.el('path', { class: 'tk-glint', d: `M${x - 11} ${y - 26.5}H${x + 3}` }, group)
  const light = sc.el('circle', { class: 'tk-light', cx: x + 9.5, cy: y - 22, r: 2.6 }, group)
  const horn = `M${x - 7} ${y - 12}H${x + 7}L${x + 13} ${y - 1}Q${x} ${y + 2.5} ${x - 13} ${y - 1}Z`
  sc.el('path', { class: 'tk-gauge', d: horn }, group)
  sc.el('ellipse', { class: 'tk-mouth', cx: x, cy: y - 1, rx: 12, ry: 2.4 }, group)
  pop(sc, 0, 1.92, group)
  return light
}

/**
 * When each length is dimensioned: its beat, and the seconds into it at which
 * its shaft, its ends, and its letter come in, and how long the shaft draws.
 */
const DIMENSIONED = {
  d: { beat: 0, ends: 5.16, length: 0.9, letter: 5.26, shaft: 4.72 },
  h: { beat: 2, ends: 2.76, length: 0.9, letter: 2.86, shaft: 2.16 },
  z: { beat: 1, ends: 5.4, length: 1, letter: 5.4, shaft: 4.7 }
} as const

/**
 * One length's dimension: its shaft, its heads and ticks, and its letter, set
 * between `y0` and `y1`.
 */
function dimension(sc: Scene, length: Length, parent: Element) {
  const x = G.dim[length]
  const when = DIMENSIONED[length]
  const group = sc.g({}, parent)
  const pole = centered(sc.el('path', { class: `tk-dim tk-stroke-${length}` }, group))
  const tick = sc.el('path', { class: `tk-dim tk-dim-tick tk-stroke-${length}` }, group)
  const tip = centered(sc.el('path', { class: `tk-fill-${length}` }, group))
  const mark = sc.g({}, group)
  const name = letter(
    sc,
    length === 'z' ? x + 28 : x - 24,
    18,
    length,
    `tk-halo tk-dim-letter ${length === 'z' ? '' : 'tk-end'}`,
    mark
  )
  draw(sc, when.beat, when.shaft, pole, when.length)
  fade(sc, when.beat, when.ends, tip, tween(0.3))
  fade(sc, when.beat, when.ends, tick, tween(0.3))
  pop(sc, when.beat, when.letter, mark, 0.3)
  const set = (y0: number, y1: number, middle: number = (y0 + y1) / 2): void => {
    pole.setAttribute('d', shaft(x, y0, y1))
    tip.setAttribute('d', heads(x, y0, y1))
    tick.setAttribute('d', ticks(x, y0, y1))
    name.setAttribute('y', (middle + 18).toFixed(1))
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
  dimension(sc, 'z', dims).set(G.datum, G.sensor.y, (G.sensor.y + G.surf) / 2)
  cue(sc, 3, 4.28, spring(0.25, 1), q => {
    stack.setAttribute('transform', `translate(${((G.dim.h - G.dim.d) * q).toFixed(1)} 0)`)
  })
  for (const [index, part] of [d.pole, d.tip, h.pole, h.tip].entries())
    cue(sc, 3, 4.02 + 0.14 * index, hop(0.8), q => {
      part.style.transform = `scale(${(1 + 0.06 * q).toFixed(4)})`
    })
  return { dimD: d.set, dimH: h.set }
}

/**
 * The radar's cone, its three pings, and the ripples they make on the water,
 * with the line out to the survey's column.
 */
export function radar(sc: Scene) {
  const { x, y } = G.sensor
  const ext = sc.el('path', { class: 'tk-line tk-line-ext', d: `M${x + 18} ${y}H${G.dim.z + 14}` })
  draw(sc, 0, 4.56, ext)
  const cone = sc.el('path', { class: 'tk-cone' })
  fade(sc, 0, 2.42, cone, tween(0.3))
  const pings = [0, 1, 2].map(() => sc.el('path', { class: 'tk-ping' }))
  const ripples = [0, 1, 2].map(() => sc.el('ellipse', { class: 'tk-ripple' }))
  for (const ping of pings) fade(sc, 0, 2.42, ping, tween(0.3))
  for (const ripple of ripples) fade(sc, 0, 2.92, ripple, tween(0.3))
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
  const [left, right] = [G.sensor.x - w, G.sensor.x + w].map(x => `${x.toFixed(1)} ${y.toFixed(1)}`)
  ping.setAttribute('d', `M${left}Q${G.sensor.x} ${(y + 4 + 6 * q).toFixed(1)} ${right}`)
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
  const side = (sign: number): string =>
    `M${G.sensor.x + sign * half(0)} ${top}L${G.sensor.x + sign * half(1)} ${(bottom - 5).toFixed(1)}`
  tide.cone.setAttribute('d', side(-1) + side(1))
  tide.pings.forEach((ping, index) =>
    pulse({ ping, ripple: tide.ripples[index]! }, (sec / 1.6 + index / 3) % 1, top, bottom)
  )
  tide.light.style.opacity = (0.45 + 0.55 * clamp(1 - (((sec / 1.6) % (1 / 3)) * 3) / 0.4)).toFixed(3)
}
