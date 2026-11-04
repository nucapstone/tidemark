import { figures }             from '../../common/listed.ts'
import * as svg                from '@tidemark/kit/drawing'
import { SOUNDINGS }           from '../../front/plate/schemas.ts'
import { type Drawing, swell } from '../frame/kit.ts'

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
