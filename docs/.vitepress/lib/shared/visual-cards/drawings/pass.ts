import { formatHex, interpolate } from 'culori'
import { quantile }               from 'd3-array'

import * as svg                                                                     from '@tidemark/kit/drawing'
import { DEFAULTS, PASS, RESAMPLES, SAMPLES, type Sample, cell, reduced, selected } from '../../heights/pass.ts'
import { type Drawing, marked }                                                     from '../frame/kit.ts'

/**
 * The samples within reach of the gauge and those the reduction keeps, the
 * one height it reduces them to, and how far the kept heights spread about it.
 */
const { usable: USABLE, within: WITHIN } = selected(DEFAULTS)
const KEEPS  = new Set(USABLE)
const INSIDE = new Set(WITHIN)
const MIDDLE = reduced(USABLE, DEFAULTS.reduction, RESAMPLES).height
const SPREAD = quantile(USABLE, 0.75, one => Math.abs(one.height - MIDDLE))!
/**
 * The surfaces the samples within reach lie over that the reduction leaves
 * out, as the product names them.
 */
const LEFT   = [...new Set(WITHIN.filter(one => !KEEPS.has(one)).map(one => one.surface.replaceAll('_', ' ')))]
const COUNT  = new Intl.NumberFormat('en-US')

/**
 * A color `share` of the way along `stops`, mixed in sRGB.
 */
const along = (stops: readonly string[], share: number): string =>
  formatHex(interpolate([...stops], 'rgb')(svg.clamp(share)))

const kilometers = (value: number): string => `${value / 1000} km`
const meters     = (value: number): string => `${value.toFixed(2).replace('-', '−')} m`

/**
 * Reducing a Pass as every sample brought to one height: a disc reaching the
 * pass's whole ten kilometers, every sample faint, those within the
 * reduction's reach lit and toned by height, the few it leaves out ringed,
 * and down the side each step's count, from the samples in the pass to those
 * within reach, to those it keeps, and to the one height, each tied to the
 * ring it counts.
 */
export const pass: Drawing = ([x, y, w, h], context) => {
  const { id, letters: { figure, widthOf }, pen } = context
  const radius = Math.min(h / 2 - 6, (w - 250) / 2)
  const middle: svg.Point = [x + radius + 2, y + h / 2]
  const scale  = radius / PASS.radius
  const inner  = DEFAULTS.radius * scale
  const kx     = middle[0] + radius + 44
  const size   = Math.min(46, (x + w - kx - 16) / widthOf(meters(MIDDLE), 'title', 1))
  const at     = ([east, north]: svg.Point): svg.Point => [middle[0] + east * scale, middle[1] - north * scale]
  const toneOf = (height: number): string => along([pen.cold, pen.mid, pen.warm], (svg.clamp((height - MIDDLE) / SPREAD, -1, 1) + 1) / 2)
  const filled = (one: Sample): svg.Attributes => KEEPS.has(one)
    ? { fill: toneOf(one.height) }
    : { fill: pen.faint, opacity: INSIDE.has(one) ? 0.9 : 0.32 }
  const steps  = [
    { at: y + 58, ring: radius, value: SAMPLES.length, words: ['In the pass,', `within ${kilometers(PASS.radius)}`] },
    { at: y + 176, ring: inner, value: WITHIN.length, words: [`Within ${kilometers(DEFAULTS.radius)},`, 'the reach'] },
    { at: y + 294, ring: 0, value: USABLE.length, words: ['Kept, over water', `${WITHIN.length - USABLE.length} left out over`, LEFT.join(' or ')] }
  ]
  const tie    = (ring: number, top: number): string => {
    const angle = Math.asin(svg.clamp((top - 14 - middle[1]) / Math.max(ring, 1), -0.95, 0.95))
    const from: svg.Point = ring ? [middle[0] + ring * Math.cos(angle), middle[1] + ring * Math.sin(angle)] : middle
    return svg.el('path', { 'd': svg.trail([from, [kx - 12, top - 14]]), 'stroke': pen.quiet, 'stroke-dasharray': '2 3', 'stroke-opacity': 0.8 })
  }
  return [
    svg.el('clipPath', { id: id('samples') }, [svg.circle(middle, radius)]),
    svg.circle(middle, radius, { fill: pen.tile, opacity: 0.55 }),
    svg.el('g', { 'clip-path': `url(#${id('samples')})` }, SAMPLES.map(one => svg.el('path', { d: svg.polygon(cell(one).map(at)), ...filled(one) }))),
    svg.circle(middle, radius, { fill: 'none', stroke: pen.faint }),
    svg.circle(middle, inner, { 'fill': 'none', 'stroke': pen.ink, 'stroke-dasharray': '6 4', 'stroke-width': 2 }),
    ...WITHIN.filter(one => !KEEPS.has(one)).map(one => svg.circle(at([one.east, one.north]), 5, { 'fill': 'none', 'stroke': pen.ink, 'stroke-width': 1.4 })),
    marked(context, [['anchor', middle, 1.8]]),
    ...steps.map(({ at: top, ring, value, words }) => tie(ring, top) + figure(COUNT.format(value), words, [kx, top], size, pen.ink, pen.quiet)),
    svg.el('path', { d: svg.level(y + 414, kx, x + w), stroke: pen.faint }),
    figure(meters(MIDDLE), ['Their median,', 'one height'], [kx, y + 470], size, pen.ink, pen.quiet, { hue: pen.pass })
  ].join('')
}
