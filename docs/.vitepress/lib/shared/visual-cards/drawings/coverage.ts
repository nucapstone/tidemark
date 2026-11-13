import * as svg               from '@tidemark/kit/drawing'
import * as coverage          from '../../findings/coverage.ts'
import { type Drawing, rule } from '../frame/kit.ts'

/**
 * Where Each Gauge Sits Across Each Pass as a lane for every pass, each place
 * it reaches a dot at its distance off the track about the dashed nadir, in
 * the gauge's hue under the swath and the sand's in the gap beneath it.
 */
export const lanes: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const reach = coverage.SEARCHED.widest / 1000
  const pitch = (h - 100) / coverage.NUMBERS.length
  const xOf   = (km: number): number => svg.lerp(x + 20, x + w - 20, (svg.clamp(km, -reach, reach) + reach) / (2 * reach))
  return [
    svg.el('path', { 'd': svg.plumb(xOf(0), y + 46, y + h - 40), 'stroke': pen.quiet, 'stroke-dasharray': '8 5', 'stroke-width': 2 }),
    ...coverage.NUMBERS.flatMap((number, at) => {
      const middle = y + 50 + pitch * (at + 0.5)
      return [
        svg.el('path', { d: svg.level(middle + pitch / 2, x + 20, x + w - 20), stroke: pen.faint, 'stroke-width': 1 }),
        ...coverage.LANES.flatMap(lane => lane.cells.filter(cell => cell.number === number && cell.paired > 0))
          .map(cell => svg.circle([xOf(cell.km), middle], 5, { fill: cell.zone === 'gap' ? pen.sand : pen.gauge }))
      ]
    }),
    caps('Where each gauge sits across each pass', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${coverage.NUMBERS.length} passes, ${coverage.LANES.length} places`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * Passes Paired Each Cycle as a calendar, a row for each year and a cell for
 * each cycle in it, washed darker the more passes the cycle pairs, with a
 * band of Apricot along the top of each cell holding a look gone missing.
 */
export const cycles: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const years = [...new Set(coverage.CYCLES.map(one => new Date(one.start).getUTCFullYear()))]
  const most  = Math.max(...coverage.CYCLES.map(one => one.paired))
  const span  = coverage.REPEAT
  const [cw, ch] = [(w - 40) / 18, (h - 110) / years.length]
  return [
    ...coverage.CYCLES.flatMap(one => {
      const year   = new Date(one.start).getUTCFullYear()
      const [cx, cy] = [x + 40 + Math.floor((one.start - Date.UTC(year, 0, 1)) / span) * cw, y + 50 + years.indexOf(year) * ch]
      return [
        svg.el('rect', { 'fill': pen.cold, 'fill-opacity': svg.fixed(0.12 + 0.68 * one.paired / most, 3), 'height': svg.fmt(ch - 4), 'width': svg.fmt(cw - 4), 'x': svg.fmt(cx), 'y': svg.fmt(cy) }),
        ...one.missing > 0 ? [svg.el('rect', { fill: pen.warm, height: 6, width: svg.fmt(cw - 4), x: svg.fmt(cx), y: svg.fmt(cy) })] : []
      ]
    }),
    caps('Passes paired each cycle', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${coverage.CYCLES.length} cycles, ${years.length} years`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * From Looks Due to Passes Kept as a square for every ten looks due, row
 * after row in the order of their fates, each fate in its own hue: kept,
 * set aside, before the first pair, never compared, held with no pair, and
 * missing.
 */
export const looks: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const hues: Readonly<Record<coverage.Fate, string>> = {
    before: pen.sand, kept: pen.gauge, missing: pen.warm, never: pen.mid, screened: pen.solve, unpaired: pen.cold
  }
  const fates   = coverage.FATES.flatMap(fate => Array.from({ length: Math.round(coverage.FATE_TOTALS[fate] / 10) }, () => fate))
  const columns = 30
  const pitch   = Math.min((w - 40) / columns, (h - 110) / Math.ceil(fates.length / columns))
  return [
    ...fates.map((fate, at) => svg.el('rect', {
      fill   : hues[fate],
      height : svg.fmt(pitch - 3),
      width  : svg.fmt(pitch - 3),
      x      : svg.fmt(x + 20 + at % columns * pitch),
      y      : svg.fmt(y + 50 + Math.floor(at / columns) * pitch)
    })),
    caps('From looks due to passes kept', [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${coverage.DUE.toLocaleString('en-US')} looks, ${Math.round(coverage.FATE_TOTALS.kept / coverage.DUE * 100)}% kept`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}
