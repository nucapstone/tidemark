import * as svg               from '@tidemark/kit/drawing'
import * as tried             from '../../findings/corrections.ts'
import { type Drawing, rule } from '../frame/kit.ts'

/**
 * The Corrections That Did Not Hold as a row of discs for each group, one disc
 * for each correction, filled where it failed and ringed where it held, is still
 * open, or came to no verdict.
 */
export const corrections: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const rows = tried.GROUPS.length
  const step = (h - 90) / Math.max(1, rows - 1)
  const { failed, none, open } = tried.counts()
  return [
    ...tried.GROUPS.flatMap((group, row) => group.corrections.map((one, index) =>
      svg.circle([x + 12 + index * 22, y + 50 + row * step], 8, one.verdict === 'failed'
        ? { fill: pen.warm }
        : { 'fill': 'none', 'stroke': pen.gauge, 'stroke-width': 2 }))),
    caps('Corrections that did not hold', [x, y + 22], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${failed + none + open} corrections, ${failed} failed`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}
