import * as svg                      from '@tidemark/kit/drawing'
import { centimeters }              from '../../common/lengths.ts'
import * as pairing                 from '../../pairing/pairing.ts'
import * as residuals               from '../../residuals/residuals.ts'
import { type Drawing, rule, swell } from '../frame/kit.ts'

/**
 * The Height From Orbit as three lengths standing on the datum, h from the
 * datum to the water, d from the water up to the sensor, and z beside them
 * from the datum to the sensor, each lettered in the tone the site gives it.
 */
export const anchors: Drawing = ([x, y, , h], { ground, letters: { caps, said, words }, pen }) => {
  const datum  = y + h - 34
  const water  = y + h * 0.5
  const sensor = y + 70
  const bar    = 54
  const hx     = x + 150
  const zx     = x + 300
  const tx     = x + 430
  const wave   = swell(x, x + 380, water, 4, 80)
  const length = (cx: number, from: number, to: number, hue: string, letter: string): string =>
    svg.el('rect', { fill: hue, height: from - to, opacity: 0.88, rx: 4, width: bar, x: cx - bar / 2, y: to })
    + words(letter, [cx, (from + to) / 2 + 26], { anchor: 'middle', face: 'title', fill: ground, size: 70 })
  const told   = [
    ['h', pen.pass, 'The water’s height', 'from orbit'],
    ['d', pen.gauge, 'The gauge’s distance', 'down to the water'],
    ['z', pen.solve, 'The sensor’s elevation', 'the two point at']
  ] as const
  return [
    svg.el('path', { 'd': `${svg.trail(wave)} L${svg.xy([x + 380, datum])} L${svg.xy([x, datum])} Z`, 'fill': pen.water, 'fill-opacity': 0.6 }),
    svg.el('path', { 'd': svg.trail(wave), 'fill': 'none', 'stroke': pen.trace, 'stroke-width': 2 }),
    rule(sensor, hx - 60, zx + 40, pen.ink, { 'stroke-dasharray': '4 4' }),
    svg.el('rect', { fill: pen.ink, height: 14, rx: 2, width: 40, x: hx - 20, y: sensor - 14 }),
    caps('Sensor', [x, sensor + 4], pen.ink, { size: 13 }),
    caps('Water', [x, water - 12], pen.trace, { size: 13 }),
    length(hx, datum, water, pen.pass, 'h'),
    length(hx, water - 2, sensor, pen.gauge, 'd'),
    length(zx, datum, sensor, pen.solve, 'z'),
    svg.el('path', { 'd': svg.level(datum, x, x + 380), 'stroke': pen.shore, 'stroke-dasharray': '8 5', 'stroke-width': 1.6 }),
    caps('NAVD 88', [x, datum + 22], pen.shore, { size: 13 }),
    words('z = h + d', [tx, y + 130], { face: 'title', fill: pen.ink, size: 64 }),
    ...told.map(([letter, hue, one, two], k) => said(letter, [tx, y + 214 + k * 92], hue, 40, 'title')
      + said(one, [tx + 44, y + 200 + k * 92], pen.ink, 19)
      + said(two, [tx + 44, y + 224 + k * 92], pen.quiet, 17))
  ].join('')
}

/**
 * Pairing a Pass as the gauge's level joined reading to reading through the
 * pass, SWOT's height above the instant it crossed, and the residual between
 * that height and the level the readings either side give it.
 */
export const pairs: Drawing = ([x, y, w, h], { ground, letters: { caps, said }, pen }) => {
  const readings = pairing.readingsOf('regular')
  const [first, last] = [readings[0]!, readings.at(-1)!]
  const bracket  = pairing.bracketOf(readings)
  const xOf      = (minutes: number): number => svg.lerp(x + 20, x + w - 20, (minutes - first) / (last - first))
  const yOf      = (meters: number): number => svg.lerp(y + h - 60, y + 90, (meters - 0.1) / 1.2)
  const at       = (minutes: number): svg.Point => [xOf(minutes), yOf(pairing.levelAt(minutes))]
  const pass     = xOf(0)
  const swot     = yOf(pairing.levelAt(0) + pairing.TUNINGS.wide.above)
  const met      = yOf(pairing.pairedOf(bracket))
  return [
    svg.el('path', { 'd': svg.plumb(pass, y + 60, y + h - 40), 'stroke': pen.pass, 'stroke-dasharray': '6 5', 'stroke-width': 1.6 }),
    svg.el('path', { 'd': svg.trail(readings.map(at)), 'fill': 'none', 'stroke': pen.gauge, 'stroke-width': 2.4 }),
    ...readings.map(minutes => svg.circle(at(minutes), 3.4, { fill: pen.gauge })),
    svg.el('path', { 'd': svg.plumb(pass, swot, met), 'stroke': pen.solve, 'stroke-linecap': 'round', 'stroke-width': 4 }),
    svg.circle([pass, met], 6, { 'fill': ground, 'stroke': pen.gauge, 'stroke-width': 2.4 }),
    svg.circle([pass, swot], 7, { fill: pen.pass }),
    said('SWOT height', [pass + 16, swot - 4], pen.pass, 17),
    said('Paired level', [pass + 16, met + 22], pen.gauge, 17),
    said('Residual', [pass - 16, (swot + met) / 2 + 6], pen.solve, 17, 'text', 'end'),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`Readings ${pairing.WINDOW} min apart at most`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * Each Gauge Against SWOT as every gauge's median residual a point on the line
 * of its median absolute deviation, filled where the lab rates the gauge high
 * and a ring otherwise, the anchors above the targets, against the goal's band
 * either side of zero on an axis reaching ±100 cm.
 */
export const residualsOf: Drawing = ([x, y, w, h], { ground, letters: { caps }, pen }) => {
  const reach    = Number(residuals.OPENS)
  const [lo, hi] = [x + 24, x + w - 24]
  const xOf      = (value: number): number =>
    svg.lerp(lo, hi, (svg.clamp(value, -reach, reach) + reach) / (2 * reach))
  const sections = residuals.sectionsOf()
  const rows     = sections.reduce((sum, section) => sum + section.gauges.length + 1, 0)
  const tall     = (h - 70) / rows
  const marks: string[] = []
  let row = 0
  for (const section of sections) {
    marks.push(caps(section.label, [x, y + 40 + (row + 0.7) * tall], pen.quiet, { size: 13 }))
    row += 1
    for (const gauge of section.gauges) {
      const middle = y + 40 + (row + 0.5) * tall
      marks.push(
        svg.el('path', { 'd': svg.level(middle, xOf(gauge.median - gauge.mad), xOf(gauge.median + gauge.mad)), 'stroke': pen.cold, 'stroke-linecap': 'round', 'stroke-width': 2 }),
        svg.circle([xOf(gauge.median), middle], 4.2, gauge.tier === 'high'
          ? { fill: pen.cold }
          : { 'fill': ground, 'stroke': pen.cold, 'stroke-width': 2 })
      )
      row += 1
    }
  }
  const [from, to] = [xOf(-residuals.GOAL), xOf(residuals.GOAL)]
  return [
    svg.el('rect', { 'fill': pen.gauge, 'fill-opacity': 0.2, 'height': svg.fixed(h - 50, 2), 'width': svg.fixed(to - from, 2), 'x': svg.fixed(from, 2), 'y': y + 30 }),
    svg.el('path', { 'd': svg.plumb(xOf(0), y + 30, y + h - 20), 'stroke': pen.quiet, 'stroke-width': 1 }),
    caps(`±${residuals.GOAL} cm goal`, [(from + to) / 2, y + 20], pen.gauge, { anchor: 'middle', size: 13 }),
    ...marks,
    caps(centimeters(-reach, { trimmed: true }), [lo, y + h], pen.quiet, { size: 13 }),
    caps(centimeters(reach, { signed: true, trimmed: true }), [hi, y + h], pen.quiet, { anchor: 'end', size: 13 })
  ].join('')
}
