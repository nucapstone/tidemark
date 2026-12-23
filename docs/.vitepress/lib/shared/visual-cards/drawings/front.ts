import * as svg from '@tidemark/kit/drawing'

import { centimeters } from '../../common/lengths.ts'
import { figures } from '../../common/listed.ts'
import { OVERALL, PLACED } from '../../front/pier/passes.ts'
import { tideOf } from '../../front/pier/tide.ts'
import { SOUNDINGS } from '../../front/plate/schemas.ts'
import { RECORDING } from '../../talk/recording/recorded.ts'
import { chapters } from '../../talk/recording/recording.ts'
import { type Drawing, rule, swell, tile } from '../frame/kit.ts'

/**
 * Portland's retained passes and the gauge readings beneath them on the
 * same tide curve as the front page.
 */
export const pier: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const across = (phase: number): number => x + 12 + phase * (w - 24)
  const down = (cm: number): number => y + 42 + ((280 - cm) / 500) * (h - 54)
  const tide = tideOf(across, down)
  return [
    caps(`Portland · ${PLACED.length} passes`, [x, y + 24], pen.ink, { size: 17 }),
    caps(`Median ${centimeters(OVERALL.median, { signed: true })}`, [x + w, y + 24], pen.solve, {
      anchor: 'end',
      size: 17
    }),
    svg.el('path', { d: tide.envelope, fill: pen.water, opacity: 0.35 }),
    svg.el('path', { d: tide.curve, fill: 'none', stroke: pen.trace }),
    svg.el('path', { d: svg.level(down(0), x, x + w), stroke: pen.quiet, 'stroke-dasharray': '8 5' }),
    ...PLACED.map(({ phase, trace }) => {
      const at = across(phase)
      return (
        svg.el('path', { d: svg.level(down(trace.level), at - 4, at + 4), stroke: pen.gauge, 'stroke-width': 2 }) +
        svg.circle([at, down(trace.height)], 4, { fill: pen.solve })
      )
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
  const layer = (h - 16) / SOUNDINGS.length
  const bottom = y + h
  const tones = [0.95, 0.75, 0.55, 0.35]
  const layers = SOUNDINGS.map((section, k) => {
    const top = bottom - layer * (k + 1)
    return (
      svg.el('rect', {
        fill: pen.tile,
        height: svg.fixed(layer - 6, 2),
        opacity: tones[k]!,
        rx: 8,
        width: w,
        x,
        y: svg.fixed(top + 3, 2)
      }) +
      said(figures(k + 1), [x + 24, top + layer * 0.62], pen.quiet, 22, 'numerals') +
      said(section.label, [x + 76, top + layer * 0.62], pen.ink, Math.min(64, layer * 0.5), 'title')
    )
  })
  const level = bottom - layer * 1.1
  const water = swell(x, x + w, level, 4, 90)
  return [
    ...layers,
    svg.el('path', {
      d: `${svg.trail(water)} L${svg.xy([x + w, bottom])} L${svg.xy([x, bottom])} Z`,
      fill: pen.water,
      'fill-opacity': 0.5
    }),
    svg.el('path', { d: svg.trail(water), fill: 'none', stroke: pen.trace, 'stroke-width': 2.4 }),
    svg.el('path', {
      d: svg.level(bottom - 1, x, x + w),
      stroke: pen.shore,
      'stroke-dasharray': '8 5',
      'stroke-width': 1.6
    }),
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
  const frame = h * 0.5
  const strip = y + frame + 30
  const center = [x + w / 2, y + frame / 2] as const
  const reach = chapters(RECORDING, []).map(({ at, end }) => [at, end] as const)
  return [
    tile([x, y, w, frame], pen.tile, pen.faint, 14),
    svg.el('path', {
      d:
        svg.trail([
          [center[0] - 22, center[1] - 28],
          [center[0] + 30, center[1]],
          [center[0] - 22, center[1] + 28]
        ]) + 'Z',
      fill: pen.ink
    }),
    ...reach.map(([from, to], index) =>
      tile(
        [x + (w * from) / RECORDING.duration + 2, strip, (w * (to - from)) / RECORDING.duration - 4, STRIP],
        index === 0 ? pen.series[0]! : 'none',
        pen.series[0]!,
        4
      )
    ),
    caps(`${RECORDING.slides.length} chapters`, [x, strip + STRIP + 30], pen.quiet, { size: 14 }),
    rule(strip + STRIP + 44, x, x + w, pen.faint),
    ...RECORDING.lines
      .slice(0, LINES)
      .map(({ words }, index) =>
        said(words, [x, strip + STRIP + 84 + index * 34], index === 0 ? pen.ink : pen.quiet, 20, 'text')
      )
  ].join('')
}
