import * as svg from '@tidemark/kit/drawing'

import { centimeters }         from '../../common/lengths.ts'
import { figures }             from '../../common/listed.ts'
import { OVERALL, PLACED }     from '../../front/pier/passes.ts'
import { tideOf }              from '../../front/pier/tide.ts'
import { SOUNDINGS }           from '../../front/plate/schemas.ts'
import { type Drawing, swell } from '../frame/kit.ts'

/**
 * Portland's retained passes and the gauge readings beneath them on the
 * same tide curve as the front page.
 */
export const pier: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const across = (phase: number): number => x + 12 + phase * (w - 24)
  const down   = (cm: number): number => y + 42 + (280 - cm) / 500 * (h - 54)
  const tide   = tideOf(across, down)
  return [
    caps(`Portland · ${PLACED.length} passes`, [x, y + 24], pen.ink, { size: 17 }),
    caps(`Median ${centimeters(OVERALL.median, { signed: true })}`, [x + w, y + 24], pen.solve, { anchor: 'end', size: 17 }),
    svg.el('path', { d: tide.envelope, fill: pen.water, opacity: 0.35 }),
    svg.el('path', { d: tide.curve, fill: 'none', stroke: pen.trace }),
    svg.el('path', { d: svg.level(down(0), x, x + w), stroke: pen.quiet, 'stroke-dasharray': '8 5' }),
    ...PLACED.map(({ phase, trace }) => {
      const at = across(phase)
      return svg.el('path', { d: svg.level(down(trace.level), at - 4, at + 4), stroke: pen.gauge, 'stroke-width': 2 })
        + svg.circle([at, down(trace.height)], 4, { fill: pen.solve })
    })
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
