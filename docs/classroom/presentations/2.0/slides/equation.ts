/**
 * The equation along slide 3's foot: h + d = z, each length's letter flying in
 * from its dimension on its beat, its icon over it, and the seventeen gauges
 * lined up beside it on the last beat.
 */
import { type Point, clamp, cubicInOut, cubicOut, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import * as site from '../../stage/site.ts'
import * as cutaway from './cutaway.ts'
import * as cues from './measurement-cues.ts'
import * as lengths from './measurement-lengths.ts'
import { SAID } from './measurement-said.ts'

/**
 * The seventeen gauges that line up on the last beat, and how many hold the
 * bar.
 */
const PIPS = { dx: 28, met: 8, n: 17, r: 9, x: 652, y: 812 } as const
/**
 * Where each length's icon stands over its letter in the equation: its row,
 * how far each letter's drawn box stands right of its anchor, and how far each
 * icon's stands below its origin.
 */
const ICON = { row: 708, right: { d: 2.2, h: 1.7, z: 2.1 }, below: { d: -3.9, h: 13.6, z: 0 } } as const
/**
 * The letter each equation slot holds.
 */
const SLOTS = ['h', '+', 'd', '=', 'z'] as const

/**
 * One letter's flight into the equation: its slot, its beat, the second of the
 * recording at which it leaves, where it starts from its slot, and how high it
 * holds on the way, if at all.
 */
interface Flight {
  arc?: number
  beat: number
  from: Point
  leaves: number
  slot: number
}

/**
 * The flights of d, z, and h, each from beside its own dimension.
 */
function flights(): Flight[] {
  const gauged = (cutaway.G.sensor.y + cutaway.G.surf) / 2 - cutaway.G.eq.y
  const measured = (cutaway.G.surf + cutaway.G.datum) / 2 - cutaway.G.eq.y
  return [
    { beat: 0, from: [cutaway.G.dim.d - 30 - cutaway.G.eq.x[2], gauged], leaves: SAID.d - 0.2, slot: 2 },
    {
      arc: gauged - 60,
      beat: 1,
      from: [cutaway.G.dim.z + 40 - cutaway.G.eq.x[4], gauged],
      leaves: SAID.z - 0.2,
      slot: 4
    },
    {
      arc: -90,
      beat: 2,
      from: [cutaway.G.dim.h - 30 - cutaway.G.eq.x[0], measured],
      leaves: SAID.h,
      slot: 0
    }
  ]
}

/**
 * The height of a letter `t` seconds into its flight: straight down into its
 * slot, or first to the height it holds and then down.
 */
function height({ arc, from }: Flight, t: number): number {
  if (arc === undefined) return lerp(from[1], 0, cues.tween(0.8, cubicOut)(t))
  const u = clamp(t / 1.2)
  return u < 0.5 ? lerp(from[1], arc, cues.swing(2 * u)) : lerp(arc, 0, cues.swing(2 * u - 1))
}

/**
 * The equation's letters: the three lengths flying in from their dimensions,
 * the operators growing in as they are said, and all five hopping once in turn
 * as the equation closes, z swelling once more as it is named.
 */
function letters(sc: Scene): void {
  const parts = SLOTS.map((symbol, index) => {
    const at = `translate(${cutaway.G.eq.x[index]} ${cutaway.G.eq.y})`
    const part = cues.centered(sc.g({}, sc.g({ transform: at })))
    lengths.letter(sc, 0, 0, symbol, 'tk-eq-letter tk-mid', part)
    return part
  })
  const flying = new Map(flights().map(flight => [flight.slot, flight]))
  const landing = cues.spring(0.42, 1.3)
  const growing = cues.spring(0.3, 0.52)
  const hopped = cues.into(3, SAID.equals + 0.7)
  const named = cues.into(3, SAID.zAgain)
  parts.forEach((part, index) => {
    const flight = flying.get(index)
    const leaves = flight ? cues.into(flight.beat, flight.leaves) : 0
    const grows = cues.into(3, index === 1 ? SAID.plus - 0.2 : SAID.equals)
    sc.tick(s => {
      const lift = -18 * cues.hop(0.56)(cues.since(s, 3) - hopped - 0.08 * index)
      const swell = index === 4 ? 1 + 0.16 * cues.hop(0.8)(cues.since(s, 3) - named) : 1
      let x = 0
      let y = 0
      let scale: number
      let shown: number
      if (flight) {
        const t = cues.since(s, flight.beat) - leaves
        shown = cues.tween(1.2, cubicInOut)(t)
        x = lerp(flight.from[0], 0, shown)
        y = height(flight, t)
        scale = lerp(0.46, 1, landing(t))
      } else {
        const q = growing(cues.since(s, 3) - grows)
        shown = clamp(q)
        scale = lerp(0.2, 1, q)
      }
      part.style.opacity = shown.toFixed(3)
      const place = `translate(${x.toFixed(1)}px, ${(y + lift).toFixed(1)}px)`
      part.style.transform = `${place} scale(${(scale * swell).toFixed(3)})`
    })
  })
}

/**
 * The group a length's icon draws in, standing over its letter.
 */
function stand(sc: Scene, length: lengths.Length, index: number): SVGGElement {
  const x = cutaway.G.eq.x[index]! + ICON.right[length]
  return cues.centered(sc.g({}, sc.g({ transform: `translate(${x} ${ICON.row - ICON.below[length]})` })))
}

/**
 * SWOT's craft and its beam over h, gliding in level along its track and
 * flashing its beam as the equation closes.
 */
function overhead(sc: Scene): void {
  const group = stand(sc, 'h', 0)
  const beam = sc.g({}, group)
  sc.el('path', { class: 'tk-shaft', d: 'M-6 10L-16 34H16L6 10Z' }, beam)
  sc.el('path', { class: 'tk-ground-h', d: 'M-16 34H16' }, beam)
  site.craft(group, 0.62)
  cues.cue(
    sc,
    2,
    cues.into(2, SAID.h + 0.9),
    cues.tween(1.6, u => u * (2 - u)),
    q => {
      group.style.opacity = q.toFixed(3)
      group.style.transform = `translateX(${(-90 * (1 - q)).toFixed(1)}px)`
    }
  )
  cues.cue(sc, 3, cues.into(3, SAID.equals + 0.7), cues.hop(0.56), q => {
    beam.style.opacity = (1 - 0.75 * q).toFixed(3)
  })
}

/**
 * An icon that drops into place over its letter at `second` of the recording,
 * in `beat`, and hops with it at the second `again`, in the fourth.
 */
function drop(
  sc     : Scene,
  group  : SVGGElement,
  beat   : number,
  second : number,
  again  : number
): void {
  const landing = cues.spring(0.4, 0.9)
  const delay = cues.into(beat, second)
  const after = cues.into(3, again)
  sc.tick(s => {
    const q = landing(cues.since(s, beat) - delay)
    const lift = -26 * (1 - q) - 14 * cues.hop(0.56)(cues.since(s, 3) - after)
    group.style.opacity = clamp(q).toFixed(3)
    group.style.transform = `translateY(${lift.toFixed(1)}px) scale(${lerp(0.5, 1, q).toFixed(3)})`
  })
}

/**
 * The gauge over d, its two pings sounding once as it lands.
 */
function sensor(sc: Scene): void {
  const group = stand(sc, 'd', 2)
  sc.el('rect', { class: 'tk-gauge', height: 19, rx: 6, width: 34, x: -17, y: -24 }, group)
  sc.el('path', { class: 'tk-gauge', d: 'M-7 -5H7L13 6Q0 9.5 -13 6Z' }, group)
  for (const k of [0, 1]) {
    const arc = `M${-10 - 7 * k} ${16 + 9 * k}Q0 ${22 + 11 * k} ${10 + 7 * k} ${16 + 9 * k}`
    const ping = sc.el('path', { class: 'tk-ping tk-ping-icon', d: arc }, group)
    cues.cue(
      sc,
      0,
      cues.into(0, SAID.d + 1.1) + 0.22 * k,
      t => clamp(t / 1.4),
      u => {
        const sounded = u < 0.5 ? cues.swing(2 * u) : lerp(1, 0.35, cues.swing(2 * u - 1))
        ping.style.opacity = sounded.toFixed(3)
      }
    )
  }
  drop(sc, group, 0, SAID.d + 0.7, SAID.equals + 0.86)
}

/**
 * The survey's benchmark over z.
 */
function benchmark(sc: Scene): void {
  const group = stand(sc, 'z', 4)
  sc.el('circle', { class: 'tk-survey', r: 20 }, group)
  sc.el('path', { class: 'tk-fill-z', d: 'M0 -10L9 6H-9Z' }, group)
  sc.el('path', { class: 'tk-level', d: 'M-13 0H13' }, group)
  drop(sc, group, 1, SAID.z + 0.9, SAID.equals + 1.02)
}

/**
 * The seventeen gauges in a row, the eight that meet the bar filling in turn
 * under a dimension in the drawing's own style.
 */
function pips(sc: Scene): void {
  const landing = cues.spring(0.35, 0.6)
  const lined = cues.into(4, SAID.within - 1.4)
  const filled = cues.into(4, SAID.five + 0.3)
  for (let k = 0; k < PIPS.n; k++) {
    const at = `translate(${PIPS.x + k * PIPS.dx} ${PIPS.y})`
    const pip = cues.centered(sc.g({}, sc.g({ transform: at })))
    cues.pop(sc, 4, lined + 0.045 * k, pip, 0.2, landing)
    const lifted = sc.g({}, pip)
    sc.el('circle', { class: 'tk-pip', r: PIPS.r }, lifted)
    if (k >= PIPS.met) continue
    const met = sc.el('circle', { class: 'tk-pip-met', r: PIPS.r }, lifted)
    cues.fade(sc, 4, filled + 0.07 * k, met, cues.tween(0.4))
    cues.cue(sc, 4, filled + 0.07 * k, cues.hop(0.5), q => {
      lifted.style.transform = `translateY(${(-10 * q).toFixed(1)}px)`
    })
  }
  const left = PIPS.x - PIPS.r
  const right = PIPS.x + (PIPS.met - 1) * PIPS.dx + PIPS.r
  const y = PIPS.y - 34
  const bar = sc.g()
  const { length, tick } = lengths.HEAD
  const across = `M${left + length * 0.7} ${y}H${right - length * 0.7}`
  const ends = `M${left} ${y - tick}V${y + tick}M${right} ${y - tick}V${y + tick}`
  sc.el('path', { class: 'tk-bar tk-stroke-z', d: across }, bar)
  sc.el('path', { class: 'tk-fill-z', d: lengths.barb(left, y, length) + lengths.barb(right, y, -length) }, bar)
  sc.el('path', { class: 'tk-dim tk-dim-tick tk-stroke-z', d: ends }, bar)
  cues.fade(sc, 4, cues.into(4, SAID.five + 0.9), bar, cues.tween(0.5))
}

/**
 * The equation: its letters, the three icons over the lengths, and the gauges.
 */
export function equation(sc: Scene): void {
  letters(sc)
  overhead(sc)
  sensor(sc)
  benchmark(sc)
  pips(sc)
}
