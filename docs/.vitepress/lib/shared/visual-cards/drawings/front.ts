import { figures }                                 from '../../common/listed.ts'
import { SCENES }                                  from '../../data/drawings.ts'
import { ADDS, ADDS_FIRST, servicesOf }            from '../../data/holdings.ts'
import * as svg                                    from '@tidemark/kit/drawing'
import { SOUNDINGS }                               from '../../front/plate/schemas.ts'
import { RECORDING }                               from '../../talk/recorded.ts'
import { chapters }                                from '../../talk/recording.ts'
import { type Drawing, rooted, rule, swell, tile } from '../frame/kit.ts'
import type { Lettering }                          from '../frame/lettering.ts'

/**
 * The scene of the instrument behind each of the two inputs that add a length,
 * as the section draws it.
 */
const SCENE: Readonly<Record<string, string>> = { passes: 'satellite', series: 'gauge' }
/**
 * The five things the comparison reads, in the order the section sets them,
 * the two lengths first, each with how it arrives.
 */
const INPUTS = [
  ...ADDS_FIRST.map(holding => ({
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

/**
 * First Soundings as four strata, the first of the four sections the front
 * page stands on its staff at the bottom where the staff's datum stands, the
 * water risen past it as the front page draws it, each layer as wide as the
 * box and lettered large.
 */
export const soundings: Drawing = ([x, y, w, h], { letters: { caps, said }, pen }) => {
  const layer  = (h - 16) / SOUNDINGS.length
  const bottom = y + h
  const tones  = [0.95, 0.75, 0.55, 0.35]
  const layers = SOUNDINGS.map((section, k) => {
    const top = bottom - layer * (k + 1)
    return svg.el('rect', { fill: pen.tile, height: svg.fixed(layer - 6, 2), opacity: tones[k]!, rx: 8, width: w, x, y: svg.fixed(top + 3, 2) })
      + said(figures(k + 1), [x + 24, top + layer * 0.62], pen.quiet, 22, 'numerals')
      + said(section.label, [x + 76, top + layer * 0.62], pen.ink, Math.min(64, layer * 0.5), 'title')
  })
  const level  = bottom - layer * 1.1
  const water  = swell(x, x + w, level, 4, 90)
  return [
    ...layers,
    svg.el('path', { 'd': `${svg.trail(water)} L${svg.xy([x + w, bottom])} L${svg.xy([x, bottom])} Z`, 'fill': pen.water, 'fill-opacity': 0.5 }),
    svg.el('path', { 'd': svg.trail(water), 'fill': 'none', 'stroke': pen.trace, 'stroke-width': 2.4 }),
    svg.el('path', { 'd': svg.level(bottom - 1, x, x + w), 'stroke': pen.shore, 'stroke-dasharray': '8 5', 'stroke-width': 1.6 }),
    caps('Datum', [x + w - 24, bottom - 10], pen.shore, { anchor: 'end', size: 13 }),
    caps('Risen past the first', [x + w - 24, level - 12], pen.trace, { anchor: 'end', size: 13 })
  ].join('')
}

/**
 * The height of the strip of chapters beneath the recording's frame, and the
 * lines of the transcript set under it.
 */
const STRIP = 22
const LINES = 3

/**
 * The recorded talk as the page sets it: the recording's frame with its play
 * mark, the strip of chapters beneath it, one segment for each slide, the
 * length of the slide's share of the recording, the first lit, and the first
 * lines of the transcript under the strip, the first marked.
 */
export const talk: Drawing = ([x, y, w, h], { letters: { caps, said }, pen }) => {
  const frame  = h * 0.5
  const strip  = y + frame + 30
  const center = [x + w / 2, y + frame / 2] as const
  const reach  = chapters(RECORDING, []).map(({ at, end }) => [at, end] as const)
  return [
    tile([x, y, w, frame], pen.tile, pen.faint, 14),
    svg.el('path', {
      d    : svg.trail([[center[0] - 22, center[1] - 28], [center[0] + 30, center[1]], [center[0] - 22, center[1] + 28]]) + 'Z',
      fill : pen.ink
    }),
    ...reach.map(([from, to], index) => tile(
      [x + w * from / RECORDING.duration + 2, strip, w * (to - from) / RECORDING.duration - 4, STRIP],
      index === 0 ? pen.series[0]! : 'none', pen.series[0]!, 4
    )),
    caps(`${RECORDING.slides.length} chapters`, [x, strip + STRIP + 30], pen.quiet, { size: 14 }),
    rule(strip + STRIP + 44, x, x + w, pen.faint),
    ...RECORDING.lines.slice(0, LINES).map(({ words }, index) =>
      said(words, [x, strip + STRIP + 84 + index * 34], index === 0 ? pen.ink : pen.quiet, 20, 'text'))
  ].join('')
}
