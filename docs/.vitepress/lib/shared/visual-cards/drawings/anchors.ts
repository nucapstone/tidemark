import * as svg                      from '@tidemark/kit/drawing'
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
