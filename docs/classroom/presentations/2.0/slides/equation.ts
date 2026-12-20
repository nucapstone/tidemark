/**
 * The equation along slide 3's foot: h + d = z, each length's letter flying in
 * from its dimension on its beat, its icon over it, and the seventeen gauges
 * lined up beside it on the last beat.
 */
import { type Point, clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import * as site from '../../stage/site.ts'
import { G, HEAD, type Length, ease, letter, shaft } from './cutaway.ts'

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
 * The letter each equation slot holds.
 */
const SLOTS = ['h', '+', 'd', '=', 'z'] as const

/**
 * The equation's letters, each in a group it flies in.
 */
function slots(sc: Scene): SVGGElement[] {
  return SLOTS.map((symbol, index) => {
    const slot = sc.g({ transform: `translate(${G.eq.x[index]} ${G.eq.y})` })
    const part = sc.g({}, slot)
    letter(sc, 0, 0, symbol, 'tk-eq-letter tk-mid', part)
    return part
  })
}

/**
 * The icon over a length's letter, `build` drawing it into a group that rises
 * on `beat`.
 */
function icon(sc: Scene, length: Length, index: number, beat: number, build: (g: SVGGElement) => void): void {
  const outer = sc.g({ transform: `translate(${G.eq.x[index]! + 2} ${ICON.row - ICON.shift[length]})` })
  build(sc.at(beat, sc.g({}, outer), 'rise'))
}

/**
 * The three icons: SWOT's craft over h, the gauge over d, the survey's mark
 * over z.
 */
function icons(sc: Scene): void {
  icon(sc, 'h', 0, 2, hop => {
    sc.el('path', { class: 'tk-beam', d: 'M-6 10L-16 34H16L6 10Z' }, hop)
    site.craft(hop, 0.62)
  })
  icon(sc, 'd', 2, 0, hop => {
    sc.el('rect', { class: 'tk-gauge', height: 19, rx: 6, width: 34, x: -17, y: -24 }, hop)
    sc.el('path', { class: 'tk-gauge', d: 'M-7 -5H7L13 6Q0 9.5 -13 6Z' }, hop)
    for (const k of [0, 1])
      sc.el(
        'path',
        { class: 'tk-ping', d: `M${-10 - 7 * k} ${16 + 9 * k}Q0 ${22 + 11 * k} ${10 + 7 * k} ${16 + 9 * k}` },
        hop
      )
  })
  icon(sc, 'z', 4, 1, hop => {
    sc.el('circle', { class: 'tk-survey', r: 20 }, hop)
    sc.el('path', { class: 'tk-fill-z', d: 'M0 -10L9 6H-9Z' }, hop)
  })
}

/**
 * The seventeen gauges and the bar over the first eight, which meet it.
 */
function pips(sc: Scene): void {
  for (let k = 0; k < PIPS.n; k++) {
    const pip = sc.at(4, sc.g({ transform: `translate(${PIPS.x + k * PIPS.dx} ${PIPS.y})` }), 'grow')
    sc.el('circle', { class: k < PIPS.met ? 'tk-pip tk-pip-met' : 'tk-pip', r: PIPS.r }, pip)
  }
  const left = PIPS.x - PIPS.r
  const right = PIPS.x + (PIPS.met - 1) * PIPS.dx + PIPS.r
  const y = PIPS.y - 34
  const bar = sc.at(4, sc.g(), 'fade')
  sc.el(
    'path',
    {
      class: 'tk-dim tk-stroke-z',
      d: shaft(left, y, y) + `M${left + HEAD.length * 0.7} ${y}H${right - HEAD.length * 0.7}`
    },
    bar
  )
  sc.el(
    'path',
    {
      class: 'tk-fill-z',
      d: `M${left} ${y}L${left + HEAD.length} ${y - HEAD.width}V${y + HEAD.width}ZM${right} ${y}L${right - HEAD.length} ${y - HEAD.width}V${y + HEAD.width}Z`
    },
    bar
  )
}

/**
 * Slot `index`'s letter flying in from `from` on `beat` after `delay`, bowing
 * by `arc` in flight and hopping when the equation closes.
 */
function fly(sc: Scene, part: SVGGElement, index: number, beat: number, delay: number, from: Point, arc = 0): void {
  sc.tick(s => {
    const q = s.p(beat, 1.2, delay, ease)
    const hop = Math.sin(Math.PI * s.p(3, 0.56, 2 + 0.08 * index, clamp))
    const drop = index === 4 || index === 0 ? arc * Math.sin(Math.PI * q) : 0
    part.style.opacity = String(clamp(q * 4))
    part.setAttribute(
      'transform',
      `translate(${lerp(from[0], 0, q).toFixed(1)} ${(lerp(from[1], 0, q) + drop - 18 * hop).toFixed(1)}) scale(${lerp(0.46, 1, q).toFixed(3)})`
    )
  })
}

/**
 * The equation: its letters flying in from the three dimensions, the
 * operators growing in when it closes, then the icons and the gauges.
 */
export function equation(sc: Scene): void {
  const flights = slots(sc)
  icons(sc)
  pips(sc)
  const mid = (G.sensor.y + G.surf) / 2
  fly(sc, flights[2]!, 2, 0, 1.2, [G.dim.d - 30 - G.eq.x[2], mid - G.eq.y])
  fly(sc, flights[4]!, 4, 1, 1.4, [G.dim.z + 40 - G.eq.x[4], mid - G.eq.y], -60)
  fly(sc, flights[0]!, 0, 2, 1.2, [G.dim.h - 30 - G.eq.x[0], (G.surf + G.datum) / 2 - G.eq.y], -90)
  sc.at(3, flights[1]!, 'grow')
  sc.at(3, flights[3]!, 'grow')
}
