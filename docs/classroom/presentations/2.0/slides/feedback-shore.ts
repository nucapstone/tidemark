/**
 * The shore rising to the Kennebec on slide 5's band: land under a hatch, the
 * river along it, and three tide staffs, each crossed out in pencil.
 */
import { lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { BAND, label, line } from './feedback-ink.ts'
import { type Pencil, type Stroke, SHAPE, jit } from './pencil.ts'

/**
 * The shore the Kennebec runs along, from the sea's end up to the right edge.
 */
const BANK: readonly (readonly [number, number])[] = [
  [846, 812],
  [890, 742],
  [940, 712],
  [1000, 694],
  [1070, 672],
  [1150, 648]
]

/**
 * The bank's height at `x`.
 */
function bankAt(x: number): number {
  for (let index = 1; index < BANK.length; index++) {
    const [bx, by] = BANK[index]!
    if (x <= bx) {
      const [ax, ay] = BANK[index - 1]!
      return lerp(ay, by, (x - ax) / (bx - ax))
    }
  }
  return BANK.at(-1)![1]
}

/**
 * A tide staff standing in the river at `x`: a board in the page's ground
 * under the ink's outline, its marks every 8 units, long and short in turn.
 */
function staff(sc: Scene, pencil: Pencil, parent: Element, x: number, index: number) {
  const y = bankAt(x) - 8
  const group = sc.g({ opacity: 0 }, parent)
  line(sc, `M${x} ${y}V${y + 12}`, group)
  sc.el('rect', { class: 'tk-fb-board', height: 54, rx: 1.5, width: 14, x: x - 7, y: y - 54 }, group)
  line(
    sc,
    Array.from({ length: 6 }, (_, mark) => `M${x - 7} ${y - 6 - 8 * mark}h${mark % 2 ? 4 : 8}`).join(''),
    group,
    'tk-fb-ticks'
  )
  sc.el('rect', { class: 'tk-fb-cap', height: 5, rx: 1.5, width: 18, x: x - 9, y: y - 58 }, group)
  const center = y - 28
  const cross = (points: ReturnType<typeof SHAPE.shaft>, seed: number): Stroke =>
    pencil
      .stroke(parent)
      .shape(points.map(([px, py], at) => [px, py - 6 * Math.sin((Math.PI * at) / 16) + 1.5 * jit(seed + at)] as const))
  return {
    a: cross(SHAPE.shaft(x - 17, center - 22, x + 17, center + 20), 70 + index * 20),
    b: cross(SHAPE.shaft(x + 16, center - 20, x - 18, center + 22), 90 + index * 20),
    group
  }
}

/**
 * The shore: land in the page's ground under a hatch, the river lying along
 * it, and three tide staffs standing in it.
 */
export function shore(sc: Scene, pencil: Pencil, parent: Element) {
  const group = sc.g({ opacity: 0 }, parent)
  const edge = `M${BANK.map(point => point.join(' ')).join('L')}`
  const clip = sc.id('land')
  sc.el('path', { d: `${edge}L1150 ${BAND.floor}Z` }, sc.el('clipPath', { id: clip }, sc.defs))
  sc.el('path', { class: 'tk-fb-land', d: `${edge}L1150 ${BAND.floor}Z` }, group)
  let hatch = ''
  for (let x = 850; x <= 1170; x += 18) hatch += `M${x} ${bankAt(Math.min(1150, x)) + 4}l-16 22`
  line(sc, hatch, group, 'tk-fb-hatch').setAttribute('clip-path', `url(#${clip})`)
  const river = BANK.slice(1).map(([x, y]) => [x, y - 8] as const)
  sc.el(
    'path',
    {
      class: 'tk-fb-river',
      d: `M${river.map(point => point.join(' ')).join('L')}L${BANK.slice(1)
        .toReversed()
        .map(point => point.join(' '))
        .join('L')}Z`
    },
    group
  )
  line(sc, edge, group)
  label(sc, 852, 628, 'KENNEBEC', 'tk-is-ink', group)
  const staffs = [960, 1040, 1120].map((x, index) => staff(sc, pencil, group, x, index))
  return { group, staffs }
}
