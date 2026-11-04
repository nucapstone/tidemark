import { SCENES }               from '../../data/drawings.ts'
import { HOLDINGS, servicesOf } from '../../data/holdings.ts'
import * as svg                 from '@tidemark/kit/drawing'
import { type Drawing, rooted } from '../frame/kit.ts'
import type { Lettering }       from '../frame/lettering.ts'

/**
 * The length each of the two inputs that add one adds, and the scene of the
 * instrument behind it, as the section draws it.
 */
const ADDS: Readonly<Record<string, 'd' | 'h'>> = { passes: 'h', series: 'd' }
const SCENE: Readonly<Record<string, string>>   = { passes: 'satellite', series: 'gauge' }
/**
 * The five things the comparison reads, in the order the section sets them,
 * the two lengths first, each with how it arrives.
 */
const INPUTS = [
  ...HOLDINGS.toSorted((one, other) => Number(Boolean(ADDS[other.key])) - Number(Boolean(ADDS[one.key]))).map(holding => ({
    adds   : ADDS[holding.key],
    key    : holding.key,
    stamps : holding.ships ? ['Shipped'] : [...new Set(servicesOf(holding).map(({ stamp }) => stamp))],
    title  : holding.name
  })),
  { adds: undefined, key: 'stakeholder', stamps: ['By hand'], title: 'The stakeholder' }
]

/**
 * How each input arrives, each word in a chip of its own, the row starting at
 * `at` or centered on it.
 */
function chips(
  { caps, widthOf } : Lettering,
  stamps            : readonly string[],
  [x, y]            : svg.Point,
  size              : number,
  color             : string,
  anchor            : 'middle' | 'start' = 'start'
): string {
  const widths = stamps.map(stamp => widthOf(stamp.toUpperCase(), 'numerals', size, 0.08) + size * 1.2)
  let at       = anchor === 'middle' ? x - (widths.reduce((sum, one) => sum + one, 0) + size * 0.6 * (stamps.length - 1)) / 2 : x
  return stamps.map((stamp, k) => {
    const made = svg.el('rect', { fill: 'none', height: size * 1.9, rx: size * 0.3, stroke: color, width: widths[k]!, x: at, y: y - size * 1.38 })
      + caps(stamp, [at + size * 0.6, y], color, { size, spacing: 0.08 })
    at += widths[k]! + size * 0.6
    return made
  }).join('')
}

/**
 * The Data as the sum the two lengths make set large, the instrument behind
 * each length hung beneath its letter, and the three inputs that hold them
 * together set in a row along the foot.
 */
export const inputs: Drawing = ([x, y, w, h], context) => {
  const { letters, pen } = context
  const { caps, said, words } = letters
  const size  = 112
  const base  = y + 104
  const hx    = x + 196
  const dx    = x + 562
  const scene = (input: (typeof INPUTS)[number], cx: number, hue: string): string => {
    const sw  = 336
    const top = base + 52
    return svg.el('path', { 'd': svg.plumb(cx, base + 18, top + 4), 'stroke': hue, 'stroke-width': 2 })
      + rooted(SCENES[SCENE[input.key]!]!, [cx - sw / 2, top, sw, sw / 3.6], context, `sum-${input.key}`)
      + said(input.title, [cx, top + sw / 3.6 + 36], pen.ink, 26, 'title', 'middle')
      + chips(letters, input.stamps, [cx, top + sw / 3.6 + 70], 13, pen.quiet, 'middle')
  }
  const rest = INPUTS.filter(one => !one.adds)
  const fy   = y + h - 18
  const each = w / rest.length
  return [
    words('z', [x + 4, base], { face: 'title', fill: pen.solve, size }),
    words('=', [x + 88, base], { face: 'title', fill: pen.quiet, size: size * 0.7 }),
    words('h', [hx - size * 0.26, base], { face: 'title', fill: pen.pass, size }),
    words('+', [x + 362, base], { face: 'title', fill: pen.quiet, size: size * 0.7 }),
    words('d', [dx - size * 0.28, base], { face: 'title', fill: pen.gauge, size }),
    scene(INPUTS.find(one => one.adds === 'h')!, hx, pen.pass),
    scene(INPUTS.find(one => one.adds === 'd')!, dx, pen.gauge),
    svg.el('path', { d: svg.level(fy - 50, x, x + w), stroke: pen.faint }),
    caps('And what ties them together', [x, fy - 64], pen.quiet, { size: 13 }),
    ...rest.map((input, k) => said(input.title, [x + k * each, fy - 14], pen.ink, 20, 'title')
      + chips(letters, input.stamps, [x + k * each + 2, fy + 14], 12, pen.quiet))
  ].join('')
}
