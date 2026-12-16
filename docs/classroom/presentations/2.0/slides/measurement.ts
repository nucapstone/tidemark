/**
 * Slide 3, one number read two ways: an engineer's cutaway of a pier on a
 * blueprint ground, where the gauge's distance d to the water, the survey's
 * height z of the sensor, and SWOT's height h of the water are dimensioned on
 * their beats and fly into h + d = z along the foot. A second camera in the
 * right column looks down on the same pier, close in while the gauge reads d
 * and the survey sets z, then from orbit as SWOT's swaths pass over the gauge,
 * and on the last beat it folds into the card of the bar, z ± 5 cm.
 */
import { type Point, clamp, lerp, smoothstep } from '@tidemark/kit/drawing'

import type { Scene, Slide } from '../../beats/scene.ts'
import { seeded }            from '../../stage/random.ts'
import * as site             from '../../stage/site.ts'
import { heading }           from '../../stage/type.ts'

/**
 * A length the slide dimensions: the gauge's distance, SWOT's height, or the
 * survey's.
 */
type Length = 'd' | 'h' | 'z'

/**
 * The cutaway's geometry: the deck and its piles, the sensor's column and its
 * mouth, the water's mean level, the datum, the seabed, the column each length
 * is dimensioned at, and the equation's row.
 */
const G = {
  bed   : 620,
  craft : 184,
  datum : 582,
  deck  : [520, 800],
  deckY : 212,
  dim   : { d: 912, h: 952, z: 992 },
  eq    : { x: [112, 204, 296, 392, 484], y: 840 },
  piles : [552, 652, 752],
  sensor: { x: 836, y: 256 },
  surf  : 428
} as const
/**
 * The window from above, the card it folds into, and the header of both.
 */
const WINDOW = { h: 356, w: 280, x: 1240, y: 196 } as const
const CARD   = { h: 232, y: 320 } as const
const HEADER = 62
/**
 * The draftsman's arrowhead's length and half width, and a witness tick's
 * half length.
 */
const HEAD = { length: 16, tick: 11, width: 5.5 } as const
/**
 * The seventeen gauges that line up on the last beat, and how many hold the
 * bar.
 */
const PIPS = { dx: 28, met: 8, n: 17, r: 9, x: 652, y: 812 } as const
/**
 * Where each length's icon stands over its letter in the equation.
 */
const ICON = { row: 708, shift: { d: -3.9, h: 13.6, z: 0 } } as const
/**
 * The pass's path along the drawing, and the window's two cameras.
 */
const PASS  = { from: -80, to: 1700 } as const
const CAMERA = { close: { k: 2.4, x: 4, y: 6 }, wide: { k: 0.7, x: 30, y: -50 } } as const

/**
 * The letter each equation slot holds.
 */
const SLOTS = ['h', '+', 'd', '=', 'z'] as const

const ease = (u: number): number => smoothstep(clamp(u))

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
  level + 4 * Math.sin(x / 170 * 2 * Math.PI + phase) + 1.4 * Math.sin(x / 170 * 15.1 - phase * 1.7)

/**
 * The crest from `from` to `to`.
 */
function crest(from: number, to: number, level: number, phase: number): string {
  let d = ''
  for (let x = from; x <= to + 12; x += 12) d += `${d ? 'L' : 'M'}${Math.min(x, to)} ${surface(Math.min(x, to), level, phase).toFixed(1)}`
  return d
}

/**
 * The blueprint's grid across the whole stage, a minor line every 20 and a
 * major every 100.
 */
function grid(sc: Scene): void {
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
 * A letter in the math face, its size and hue the sheet's.
 */
const letter = (sc: Scene, x: number, y: number, value: string, cls: string, parent?: Element): SVGTextElement =>
  sc.text(x, y, value, `tk-math-l tk-letter tk-letter-${value} ${cls}`, {}, parent)

/**
 * The pier in wood, the water over it, and the seabed, datum, and drawn lines
 * of its construction, each drawn along its length on the first beat.
 */
function pier(sc: Scene): { surf: SVGPathElement, water: SVGPathElement } {
  const { bed, datum, deck, deckY, piles, sensor, surf } = G
  const reach = (surf - sensor.y) * 0.1 + 6
  const wood  = sc.at(0, sc.g(), 'fade')
  sc.el('rect', { class: 'tk-wood', height: 22, width: deck[1] - deck[0], x: deck[0], y: deckY }, wood)
  for (const x of piles) {
    sc.el('rect', { class: 'tk-wood', height: bed + 16 - deckY - 22, width: 16, x, y: deckY + 22 }, wood)
    sc.el('rect', { class: 'tk-wet', height: 2 * reach, width: 16, x, y: surf - reach }, wood)
    sc.el('path', { class: 'tk-growth', d: `M${x} ${bed + 16}V${surf + reach + 2}H${x + 16}V${bed + 16}Z` }, wood)
  }
  const water = sc.at(0, sc.el('path', { class: 'tk-water' }), 'fade')
  let hatch   = ''
  for (let x = 16; x <= 1616; x += 22) hatch += `M${x} ${bed}l-16 22`
  sc.at(0, sc.el('path', { class: 'tk-line', d: `M0 ${bed}H1600` }), 'draw')
  sc.at(0, sc.el('path', { class: 'tk-line tk-line-thin', d: hatch }), 'draw')
  sc.at(0, sc.el('path', { class: 'tk-line tk-line-datum', d: `M0 ${datum}H1600` }), 'draw')
  sc.at(1, sc.text(96, datum - 16, 'NAVD 88', 'tk-label-ink tk-label-wide tk-halo'), 'rise')
  const braceTop = deckY + 40
  const braceEnd = Math.min(surf - 40, deckY + 200)
  let braces     = ''
  for (let i = 0; i < piles.length - 1; i++) {
    const a = piles[i]! + 16
    const b = piles[i + 1]!
    braces += `M${a} ${braceTop}L${b} ${braceEnd}M${b} ${braceTop}L${a} ${braceEnd}`
  }
  const armY = deckY + 11
  sc.at(0, sc.el('path', { class: 'tk-line tk-line-wood', d: `M${deck[0]} ${deckY}H${deck[1]}V${deckY + 22}H${deck[0]}Z` }), 'draw')
  sc.at(0, sc.el('path', { class: 'tk-line tk-line-wood', d: piles.map(x => `M${x} ${deckY + 22}V${bed + 16}M${x + 16} ${deckY + 22}V${bed + 16}`).join('') }), 'draw')
  sc.at(0, sc.el('path', { class: 'tk-line tk-line-thin tk-line-wood', d: braces }), 'draw')
  sc.at(0, sc.el('path', { class: 'tk-line', d: `M${deck[1]} ${armY}H${sensor.x + 18}M${sensor.x} ${armY}V${sensor.y - 26}` }), 'draw')
  return { surf: sc.at(0, sc.el('path', { class: 'tk-line tk-line-surface' }), 'fade'), water }
}

/**
 * The radar gauge on its arm, a clamp, a housing with a status light, and a
 * flared horn whose mouth stands at the sensor's level.
 */
function gauge(sc: Scene): SVGCircleElement {
  const { x, y } = G.sensor
  const group    = sc.at(0, sc.g(), 'grow')
  sc.el('rect', { class: 'tk-ink-fill', height: 12, rx: 2.5, width: 14, x: x - 7, y: G.deckY + 5 }, group)
  sc.el('rect', { class: 'tk-gauge', height: 19, rx: 6, width: 34, x: x - 17, y: y - 31 }, group)
  const light = sc.el('circle', { class: 'tk-light', cx: x + 9.5, cy: y - 22, r: 2.6 }, group)
  sc.el('path', { class: 'tk-gauge', d: `M${x - 7} ${y - 12}H${x + 7}L${x + 13} ${y - 1}Q${x} ${y + 2.5} ${x - 13} ${y - 1}Z` }, group)
  return light
}

/**
 * One length's dimension: its shaft, its heads and ticks, and its letter, set
 * between `y0` and `y1` with the letter at `at`.
 */
function dimension(sc: Scene, length: Length, beat: number, parent: Element): (y0: number, y1: number) => void {
  const x     = G.dim[length]
  const group = sc.g({}, parent)
  const pole  = sc.at(beat, sc.el('path', { class: `tk-dim tk-stroke-${length}` }, group), 'draw')
  const ends  = sc.at(beat, sc.g({}, group), 'fade')
  const tip   = sc.el('path', { class: `tk-fill-${length}` }, ends)
  const tick  = sc.el('path', { class: `tk-dim tk-dim-tick tk-stroke-${length}` }, ends)
  const mark  = sc.at(beat, sc.g({}, group), 'grow')
  const name  = letter(sc, length === 'z' ? x + 28 : x - 24, 18, length, `tk-halo tk-dim-letter ${length === 'z' ? '' : 'tk-end'}`, mark)
  return (y0, y1) => {
    pole.setAttribute('d', shaft(x, y0, y1))
    tip.setAttribute('d', heads(x, y0, y1))
    tick.setAttribute('d', ticks(x, y0, y1))
    name.setAttribute('y', ((y0 + y1) / 2 + 18).toFixed(1))
  }
}

/**
 * The equation along the foot, its icons over each letter, and the seventeen
 * gauges that line up beside it on the last beat. Returns the group each of
 * the equation's letters flies in, in the order the slots hold them.
 */
function equation(sc: Scene): SVGGElement[] {
  const flights: SVGGElement[] = []
  SLOTS.forEach((symbol, index) => {
    const slot = sc.g({ transform: `translate(${G.eq.x[index]} ${G.eq.y})` })
    const fly  = sc.g({}, slot)
    letter(sc, 0, 0, symbol, 'tk-eq-letter tk-mid', fly)
    flights.push(fly)
  })
  const place = (length: Length, index: number, beat: number, build: (g: SVGGElement) => void): void => {
    const outer = sc.g({ transform: `translate(${G.eq.x[index]! + 2} ${ICON.row - ICON.shift[length]})` })
    const hop   = sc.at(beat, sc.g({}, outer), 'rise')
    build(hop)
  }
  place('h', 0, 2, hop => {
    sc.el('path', { class: 'tk-beam', d: 'M-6 10L-16 34H16L6 10Z' }, hop)
    site.craft(hop, 0.62)
  })
  place('d', 2, 0, hop => {
    sc.el('rect', { class: 'tk-gauge', height: 19, rx: 6, width: 34, x: -17, y: -24 }, hop)
    sc.el('path', { class: 'tk-gauge', d: 'M-7 -5H7L13 6Q0 9.5 -13 6Z' }, hop)
    for (const k of [0, 1]) sc.el('path', { class: 'tk-ping', d: `M${-10 - 7 * k} ${16 + 9 * k}Q0 ${22 + 11 * k} ${10 + 7 * k} ${16 + 9 * k}` }, hop)
  })
  place('z', 4, 1, hop => {
    sc.el('circle', { class: 'tk-survey', r: 20 }, hop)
    sc.el('path', { class: 'tk-fill-z', d: 'M0 -10L9 6H-9Z' }, hop)
  })
  for (let k = 0; k < PIPS.n; k++) {
    const pip = sc.at(4, sc.g({ transform: `translate(${PIPS.x + k * PIPS.dx} ${PIPS.y})` }), 'grow')
    sc.el('circle', { class: k < PIPS.met ? 'tk-pip tk-pip-met' : 'tk-pip', r: PIPS.r }, pip)
  }
  const left  = PIPS.x - PIPS.r
  const right = PIPS.x + (PIPS.met - 1) * PIPS.dx + PIPS.r
  const y     = PIPS.y - 34
  const bar   = sc.at(4, sc.g(), 'fade')
  sc.el('path', { class: 'tk-dim tk-stroke-z', d: shaft(left, y, y) + `M${left + HEAD.length * 0.7} ${y}H${right - HEAD.length * 0.7}` }, bar)
  sc.el('path', { class: 'tk-fill-z', d: `M${left} ${y}L${left + HEAD.length} ${y - HEAD.width}V${y + HEAD.width}ZM${right} ${y}L${right - HEAD.length} ${y - HEAD.width}V${y + HEAD.width}Z` }, bar)
  return flights
}

/**
 * What the window from above draws: the sea with its crests, the shore, the
 * pier and its gauge with pings and the survey's mark, SWOT's swaths with their
 * pixel grid, and the box that holds them.
 */
function above(sc: Scene) {
  const clipId = sc.id('win')
  const clip   = sc.el('rect', { height: WINDOW.h, rx: 10, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y }, sc.el('clipPath', { id: clipId }, sc.defs))
  const shadow = sc.at(0, sc.el('rect', { class: 'tk-win-shadow', height: WINDOW.h, rx: 10, width: WINDOW.w, x: WINDOW.x + 7, y: WINDOW.y + 7 }), 'fade')
  const outer  = sc.until(4, sc.at(0, sc.g({ 'clip-path': `url(#${clipId})` }), 'fade'))
  sc.el('rect', { class: 'tk-win-page', height: WINDOW.h, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y }, outer)
  sc.el('rect', { class: 'tk-win-sea', height: WINDOW.h, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y }, outer)
  const world = sc.g({}, outer)
  const swell = sc.g({ transform: 'rotate(-24)' }, world)
  const slide = sc.g({}, swell)
  const random = seeded(17)
  let thin = ''
  let thick = ''
  for (let n = -26; n <= 26; n++) {
    let d = ''
    for (let v = -1300; v <= 1300; v += 26) d += `${d ? 'L' : 'M'}${(n * 64 + 7 * Math.sin(v / 55 + n * 1.7) + 3 * Math.sin(v / 19 + n)).toFixed(1)} ${v}`
    if (n % 3) thin += d
    else thick += d
  }
  sc.el('path', { class: 'tk-crest', d: thin }, slide)
  sc.el('path', { class: 'tk-crest tk-crest-thick', d: thick }, slide)
  let flecks = ''
  for (let i = 0; i < 70; i++) flecks += `M${(-1200 + random() * 2400).toFixed(0)} ${(-1200 + random() * 2400).toFixed(0)}v${(6 + random() * 8).toFixed(0)}`
  sc.el('path', { class: 'tk-fleck', d: flecks }, slide)
  sc.el('path', { class: 'tk-land', d: 'M-2400 -1200L-90 -1200C-70 -900 -160 -760 -110 -600C-70 -470 -150 -330 -90 -220C-60 -150 -60 -80 -48 -50L-48 50C-70 130 -200 170 -230 260C-260 360 -160 460 -200 600C-230 760 -120 900 -150 1200L-2400 1200Z' }, world)
  const swaths = sc.g({ transform: 'rotate(-12)' }, world)
  const revealId = sc.id('reveal')
  const reveal   = sc.el('rect', { height: 1000, width: 0, x: -1700, y: -500 }, sc.el('clipPath', { id: revealId }, sc.defs))
  const swept    = sc.g({ 'clip-path': `url(#${revealId})` }, swaths)
  let cells = ''
  for (const [y0, y1] of [[-380, -140], [-100, 140]] as const) {
    sc.el('rect', { class: 'tk-swath', height: y1 - y0, width: 3400, x: -1700, y: y0 }, swept)
    for (let x = -1700; x <= 1700; x += 40) cells += `M${x + 20} ${y0}V${y1}`
    for (let y = y0; y <= y1; y += 40) cells += `M-1700 ${y}H1700`
  }
  sc.el('path', { class: 'tk-cells', d: cells }, swept)
  const pixel = sc.at(3, sc.el('rect', { class: 'tk-pixel', height: 40, width: 40, x: -20, y: -20 }, swaths), 'grow')
  sc.el('rect', { class: 'tk-planks', height: 88, rx: 1, width: 34, x: -48, y: -44 }, world)
  sc.el('rect', { class: 'tk-ink-fill', height: 2.6, width: 12, x: -14, y: -1.3 }, world)
  const pings = [0, 1, 2].map(() => sc.el('circle', { class: 'tk-win-ping', r: 0 }, world))
  const mark  = sc.at(1, sc.el('circle', { class: 'tk-win-mark', r: 11 }, world), 'grow')
  sc.el('rect', { class: 'tk-gauge', height: 8.4, rx: 2.6, width: 11, x: -5.5, y: -4.2 }, world)
  const satellite = site.craft(outer, 0.5)
  const marks = { d: letter(sc, 0, 0, 'd', 'tk-win-letter tk-halo', outer), h: letter(sc, 0, 0, 'h', 'tk-win-letter tk-halo tk-end', outer), z: letter(sc, 0, 0, 'z', 'tk-win-letter tk-halo', outer) }
  sc.at(0, marks.d, 'grow')
  sc.at(1, marks.z, 'grow')
  sc.at(2, marks.h, 'grow')
  const box   = sc.at(0, sc.g(), 'grow')
  const frame = sc.el('rect', { class: 'tk-win-frame', height: WINDOW.h, rx: 10, width: WINDOW.w, x: WINDOW.x, y: WINDOW.y }, box)
  const band  = sc.g({}, box)
  const { x, y, w } = { w: WINDOW.w, x: WINDOW.x, y: WINDOW.y }
  sc.el('path', { class: 'tk-win-band', d: `M${x} ${y + HEADER}V${y + 10}Q${x} ${y} ${x + 10} ${y}H${x + w - 10}Q${x + w} ${y} ${x + w} ${y + 10}V${y + HEADER}Z` }, band)
  for (const [name, from, until] of [['FROM THE PIER', 0, 2], ['FROM ORBIT', 2, 4], ['THE BAR', 4, 5]] as const) {
    const part = sc.at(from, sc.text(x + 24, y + 42, name, 'tk-label-ink tk-label-wide', {}, band), 'rise')
    if (until < 5) sc.until(until, part)
  }
  const edge = sc.el('rect', { class: 'tk-win-edge', height: WINDOW.h, rx: 10, width: WINDOW.w, x, y }, box)
  return { band, clip, edge, frame, mark, outer, pings, pixel, reveal, satellite, shadow, slide, swell, world, marks }
}

/**
 * The card the window folds into: z ± 5 cm with no crew, and the lead that
 * ends on it from the survey's band.
 */
function card(sc: Scene): void {
  const x    = WINDOW.x
  const y    = CARD.y
  sc.at(4, sc.el('rect', { class: 'tk-band-z', height: 24, rx: 4, width: 40, x: G.dim.z - 20, y: G.sensor.y - 12 }), 'grow')
  const fig  = sc.at(4, sc.text(x + 24, y + 138, '', 'tk-fig-m tk-win-fig'), 'rise')
  sc.el('tspan', { class: 'tk-math-l tk-letter-z', text: 'z' }, fig)
  sc.el('tspan', { text: ' ± 5 cm' }, fig)
  sc.at(4, sc.text(x + 24, y + 196, 'with no crew', 'tk-note'), 'rise')
  sc.at(4, sc.el('path', { class: 'tk-line tk-line-lead', d: `M${G.dim.z + 22} ${G.sensor.y}H${x - 44}V${y + 30}H${x - HEAD.length}` }), 'draw')
  sc.at(4, sc.el('path', { class: 'tk-ink-fill', d: `M${x} ${y + 30}L${x - HEAD.length} ${y + 30 - HEAD.width}V${y + 30 + HEAD.width}Z` }), 'fade')
}

/**
 * Slide 3 in its five beats: the gauge's distance, the survey's height, SWOT's
 * pass, the equation closed, and the bar.
 */
export const MEASUREMENT: Slide = {
  beats : ['The gauge', 'The survey', 'SWOT', 'The equation', 'The bar'],
  cls   : 'tk-measurement',
  name  : 'One number, read two ways',

  draw(sc) {
    grid(sc)
    const { surf, water } = pier(sc)
    heading(sc, 'THE MEASUREMENT', 'One number, read two ways')
    const light = gauge(sc)
    sc.at(0, sc.el('path', { class: 'tk-line tk-line-thin tk-line-ext', d: `M${G.sensor.x + 18} ${G.sensor.y}H${G.dim.z + 14}` }), 'draw')
    const cone  = sc.at(0, sc.el('path', { class: 'tk-cone' }), 'fade')
    const pings = [0, 1, 2].map(() => sc.at(0, sc.el('path', { class: 'tk-ping' }), 'fade'))
    const ripples = [0, 1, 2].map(() => sc.at(0, sc.el('ellipse', { class: 'tk-ripple' }), 'fade'))
    const dims = sc.g()
    const stack = sc.g({}, dims)
    const dimD  = dimension(sc, 'd', 0, stack)
    const dimH  = dimension(sc, 'h', 2, dims)
    const dimZ  = dimension(sc, 'z', 1, dims)
    dimZ(G.datum, G.sensor.y)
    const flights = equation(sc)
    const craftG = sc.g()
    const beam   = sc.el('path', { class: 'tk-beam', d: `M-6 16L6 16L40 ${G.surf - G.craft - 30}L-40 ${G.surf - G.craft - 30}Z` }, craftG)
    site.craft(craftG, 0.7)
    const win = above(sc)
    card(sc)

    const fly = (index: number, beat: number, delay: number, from: Point, arc = 0): void => {
      const part = flights[index]!
      sc.tick(s => {
        const q    = s.p(beat, 1.2, delay, ease)
        const hop  = Math.sin(Math.PI * s.p(3, 0.56, 2 + 0.08 * index, clamp))
        const drop = index === 4 || index === 0 ? arc * Math.sin(Math.PI * q) : 0
        part.style.opacity = String(clamp(q * 4))
        part.setAttribute('transform', `translate(${lerp(from[0], 0, q).toFixed(1)} ${(lerp(from[1], 0, q) + drop - 18 * hop).toFixed(1)}) scale(${lerp(0.46, 1, q).toFixed(3)})`)
      })
    }
    const mid = (G.sensor.y + G.surf) / 2
    fly(2, 0, 1.2, [G.dim.d - 30 - G.eq.x[2], mid - G.eq.y])
    fly(4, 1, 1.4, [G.dim.z + 40 - G.eq.x[4], mid - G.eq.y], -60)
    fly(0, 2, 1.2, [G.dim.h - 30 - G.eq.x[0], (G.surf + G.datum) / 2 - G.eq.y], -90)
    sc.at(3, flights[1]!, 'grow')
    sc.at(3, flights[3]!, 'grow')

    const slideBy = G.dim.h - G.dim.d
    const span = (G.surf - G.sensor.y) * 0.1
    const center = [WINDOW.x + WINDOW.w / 2, WINDOW.y + HEADER + (WINDOW.h - HEADER) / 2] as const
    const rotation = -12 * Math.PI / 180
    sc.tick(s => {
      stack.setAttribute('transform', `translate(${(slideBy * ease(s.p(3, 1, 0.5, v => v))).toFixed(1)} 0)`)
      const sec   = s.seconds()
      const phase = sec * 1.3
      const level = G.surf + span * Math.sin(sec * 0.42)
      water.setAttribute('d', `${crest(-20, 1620, level, phase)}L1620 ${G.bed}L-20 ${G.bed}Z`)
      surf.setAttribute('d', crest(-20, 1620, level, phase))
      dimD(G.sensor.y, surface(G.dim.d, level, phase))
      dimH(G.datum, surface(G.dim.h, level, phase))
      const bottom = surface(G.sensor.x, level, phase)
      const top    = G.sensor.y + 6
      const fall   = bottom - 5 - top
      const half   = (q: number): number => 6 + 16 * q
      cone.setAttribute('d', `M${G.sensor.x - half(0)} ${top}L${G.sensor.x - half(1)} ${(bottom - 5).toFixed(1)}M${G.sensor.x + half(0)} ${top}L${G.sensor.x + half(1)} ${(bottom - 5).toFixed(1)}`)
      pings.forEach((ping, index) => {
        const q = (sec / 1.6 + index / 3) % 1
        const w = half(q) - 2
        const y = top + q * fall
        ping.setAttribute('d', `M${(G.sensor.x - w).toFixed(1)} ${y.toFixed(1)}Q${G.sensor.x} ${(y + 4 + 6 * q).toFixed(1)} ${(G.sensor.x + w).toFixed(1)} ${y.toFixed(1)}`)
        ping.style.strokeOpacity = (clamp(q / 0.12) * (1 - q) ** 0.6).toFixed(3)
        const ripple = ripples[index]!
        const rx     = 8 + 26 * q
        ripple.setAttribute('cx', String(G.sensor.x))
        ripple.setAttribute('cy', bottom.toFixed(1))
        ripple.setAttribute('rx', rx.toFixed(1))
        ripple.setAttribute('ry', (rx * 0.2).toFixed(1))
        ripple.style.strokeOpacity = (0.7 * (1 - q) ** 1.5).toFixed(3)
      })
      light.style.opacity = (0.45 + 0.55 * clamp(1 - ((sec / 1.6) % (1 / 3)) * 3 / 0.4)).toFixed(3)

      const approach = s.p(2, 9, 0.5, clamp)
      const across   = s.p(3, 6, 0, clamp)
      const x        = PASS.from + (G.sensor.x - PASS.from) * approach + (PASS.to - G.sensor.x) * across
      const shown    = s.p(2, 0.6, 0.3, clamp) * (1 - s.p(3, 0.6, 3, clamp))
      craftG.setAttribute('transform', `translate(${x.toFixed(1)} ${G.craft})`)
      craftG.style.opacity = shown.toFixed(3)
      beam.style.opacity   = (clamp(approach * 2 - 1) * (1 - s.p(3, 0.6, 2.4, clamp))).toFixed(3)

      const fold = ease(s.p(4, 0.9, 0.2, v => v))
      const y    = lerp(WINDOW.y, CARD.y, fold)
      const h    = lerp(WINDOW.h, CARD.h, fold)
      for (const part of [win.frame, win.clip, win.edge]) {
        part.setAttribute('y', y.toFixed(2))
        part.setAttribute('height', h.toFixed(2))
      }
      win.frame.style.fillOpacity = fold.toFixed(3)
      win.shadow.setAttribute('y', (y + 7).toFixed(2))
      win.shadow.setAttribute('height', h.toFixed(2))
      win.band.setAttribute('transform', `translate(0 ${(y - WINDOW.y).toFixed(2)})`)
      if (fold > 0.5) return

      const zoom = ease(s.p(2, 2.6, 0, v => v))
      const k    = Math.exp(lerp(Math.log(CAMERA.close.k), Math.log(CAMERA.wide.k), zoom))
      const ox    = lerp(CAMERA.close.x, CAMERA.wide.x, zoom)
      const oy    = lerp(CAMERA.close.y, CAMERA.wide.y, zoom)
      win.world.setAttribute('transform', `translate(${(center[0] - k * ox).toFixed(2)} ${(center[1] - k * oy).toFixed(2)}) scale(${k.toFixed(4)})`)
      const toScreen = (px: number, py: number): Point => [center[0] + k * (px - ox), center[1] + k * (py - oy)]
      win.slide.setAttribute('transform', `translate(${(sec * 14).toFixed(2)} 0)`)
      win.pings.forEach((ping, index) => {
        const q = s.p(0, 1, 1.5, clamp) > 0 ? (sec / 1.6 + index / 3) % 1 : 1
        ping.setAttribute('r', (4 + 30 * q).toFixed(2))
        ping.style.strokeOpacity = (1 - q).toFixed(2)
      })
      win.mark.setAttribute('transform', `rotate(${(sec * 20).toFixed(1)})`)
      const track = (x - G.sensor.x) * 0.55
      win.reveal.setAttribute('width', Math.max(0, track + 1700).toFixed(1))
      const [px, py] = toScreen(track * Math.cos(rotation) + 120 * Math.sin(rotation), track * Math.sin(rotation) - 120 * Math.cos(rotation))
      win.satellite.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(-12)`)
      win.satellite.style.opacity = shown.toFixed(3)
      const [gx, gy] = toScreen(0, 0)
      const place = (part: SVGElement, dx: number, dy: number): void => {
        part.setAttribute('x', (gx + dx).toFixed(1))
        part.setAttribute('y', (gy + dy).toFixed(1))
      }
      place(win.marks.d, 26, -22)
      place(win.marks.z, 26, 52)
      place(win.marks.h, 60, -24)
    })
  }
}
