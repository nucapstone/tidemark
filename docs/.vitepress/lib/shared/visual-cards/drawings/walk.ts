import * as svg                  from '@tidemark/kit/drawing'
import { ENTRIES, KEYS, PIECES } from '@tidemark/kit/pieces'
import { type Drawing, rule }    from '../frame/kit.ts'

/**
 * The dots set in a row under each entry, and the room each dot takes.
 */
const ACROSS = 3
const STEP   = 38
/**
 * The piece the walk opens on.
 */
const FIRST  = PIECES[0]!

/**
 * The guide's four corners round the dot at `[cx, cy]`, each two edges
 * `arm` long standing `out` from its center, as the catalog brackets the
 * piece the walk stands on.
 */
const bracket = ([cx, cy]: svg.Point, out: number, arm: number, stroke: string): string =>
  ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([sx, sy]) => {
    const [ex, ey] = [cx + sx * out, cy + sy * out]
    return svg.el('path', {
      'd'            : svg.trail([[ex, ey - sy * arm], [ex, ey], [ex - sx * arm, ey]]),
      'fill'         : 'none',
      'stroke'       : stroke,
      'stroke-width' : 2.4
    })
  }).join('')

/**
 * The Kit as the catalog's rail: the count of every piece set large over the
 * entries it falls in, each entry named over one dot per piece in the hue its
 * place in the walk takes, the first dot filled and bracketed by the guide's
 * corners, and the walk's head over the name and use of the piece it opens
 * on.
 */
export const walk: Drawing = ([x, y, w, h], { letters: { caps, figure, said, setting, widthOf }, pen }) => {
  const column = w / KEYS.length
  const rail   = y + 235
  const foot   = y + h - 95
  const dots   = KEYS.map((entry, k) => {
    const hue  = pen.series[k]!
    const left = x + k * column
    const { name, pieces } = ENTRIES[entry]
    return caps(name, [left, rail + 43], hue, { size: 14 })
      + pieces.map((piece, at) => {
        const center: svg.Point = [left + 13 + at % ACROSS * STEP, rail + 81 + Math.floor(at / ACROSS) * STEP]
        return piece.key === FIRST.key
          ? svg.circle(center, 13, { fill: hue }) + bracket(center, 20, 9, pen.quiet)
          : svg.circle(center, 12, { 'fill': 'none', 'stroke': hue, 'stroke-width': 2 })
      }).join('')
  })
  const named  = widthOf(FIRST.name, 'title', 32)
  const use    = setting(FIRST.use, 'text', { max: 19, min: 14, most: 1, width: w - named - 24 })
  return [
    figure(String(PIECES.length), ['Pieces, one dot each', `In ${KEYS.length} entries`], [x, y + 100], 120, pen.ink, pen.quiet, { hue: pen.sand }),
    rule(rail, x, x + w, pen.faint),
    ...dots,
    rule(foot, x, x + w, pen.faint),
    caps(`1 of ${PIECES.length} · ${ENTRIES[FIRST.entry].name}`, [x, foot + 30], pen.quiet, { size: 13 }),
    said(FIRST.name, [x, foot + 64], pen.ink, 32, 'title'),
    said(use.lines[0]!, [x + named + 24, foot + 62], pen.ink, use.size)
  ].join('')
}
