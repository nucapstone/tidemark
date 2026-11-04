import catalog                from '../../../rendered/stations.json' with { type: 'json' }
import { CATALOG }            from '../../catalog/schemas.ts'
import { TABLES, holdingOf }  from '../../data/holdings.ts'
import * as svg               from '@tidemark/kit/drawing'
import { type Drawing, rule } from '../frame/kit.ts'

type Column = (typeof COLUMNS)[number]

/**
 * The columns the station catalog writes, and the places that fill them, in
 * the order the catalog's card gives them their hues, each with its columns.
 */
const COLUMNS = holdingOf('catalog').tables[0]!.columns
const SOURCES = [...Map.groupBy(COLUMNS, column => column.filled ?? 'Its own key')]
/**
 * The short name each place that fills a column goes by.
 */
const SHORT = new Map(CATALOG.places.map(place => [place.filled, place.short]))

/**
 * Whether the catalog's row `row` holds a value in `column`.
 */
const held = (row: (typeof catalog)[number], column: Column): boolean =>
  (row as Record<string, unknown>)[column.name] !== null

/**
 * The share of the catalog's gauges holding a value in `column`.
 */
const shareOf = (column: Column): number => catalog.filter(row => held(row, column)).length / catalog.length

/**
 * The short name a place filling a column goes by.
 */
const sourceName = (source: string): string => SHORT.get(source) ?? source.replace(/^The /u, '')

/**
 * The station catalog's own record among the tables the package ships.
 */
const STATION = TABLES.find(table => table.schema === 'StationSchema')!

/**
 * The Table Plate as the grid by the place that fills it: the columns gathered
 * by the place that fills them, each place's columns a little apart from the
 * next, every held cell washed in that place's hue, the hues the catalog's
 * card gives the same places, and the places named down the side with their
 * counts of columns, beside the counts of the table's columns and rows.
 */
export const plate: Drawing = ([x, y, w, h], { letters: { caps, figure, said }, pen }) => {
  const hueOf = (g: number): string => pen.series[g % pen.series.length]!
  const gap   = 9
  const cw    = Math.min(21, (w - 214 - 40 - gap * (SOURCES.length - 1)) / COLUMNS.length)
  const rh    = (h - 8) / catalog.length
  const laid  = SOURCES.flatMap(([, columns], g) => columns.map(column => ({ column, g })))
  const xOf   = (k: number): number => x + k * cw + laid[k]!.g * gap
  const sx    = xOf(laid.length - 1) + cw + 40
  const size  = 76
  return [
    ...catalog.flatMap((row, r) => laid.map(({ column, g }, k) => held(row, column)
      ? svg.el('rect', {
        fill   : hueOf(g),
        height : svg.fixed(rh - 3, 2),
        rx     : 2,
        width  : svg.fixed(cw - 3, 2),
        x      : svg.fixed(xOf(k) + 1.5, 2),
        y      : svg.fixed(y + 4 + r * rh + 1.5, 2)
      })
      : svg.circle([xOf(k) + cw / 2, y + 4 + (r + 0.5) * rh], 1.3, { fill: pen.faint }))),
    figure(String(COLUMNS.length), ['Columns'], [sx, y + 2 + size * 0.78], size, pen.ink, pen.quiet),
    figure(String(catalog.length), [`Rows, one per ${STATION.row}`], [sx, y + 2 + size * 0.78 + 58 + size * 0.7], size * 0.72, pen.ink, pen.quiet),
    rule(y + 236, sx, x + w, pen.faint),
    caps('Filled by', [sx, y + 266], pen.quiet, { size: 13 }),
    ...SOURCES.map(([source, columns], g) => {
      const ly = y + 298 + g * 33
      return svg.el('rect', { fill: hueOf(g), height: 14, rx: 2, width: 14, x: sx, y: ly - 12 })
        + said(sourceName(source), [sx + 22, ly], pen.ink, 15)
        + said(String(columns.length), [x + w, ly], pen.quiet, 14, 'numerals', 'end')
    })
  ].join('')
}

/**
 * The Station Catalog as the columns turned as spokes of a wheel about all
 * the gauges, each spoke as long as the share of gauges holding it, the spokes
 * of each place that fills them gathered in its own arc and hue.
 */
export const stations: Drawing = ([x, y, , h], { letters: { caps, said }, pen }) => {
  const hueOf  = (g: number): string => pen.series[g % pen.series.length]!
  const center: svg.Point = [x + h / 2 - 22, y + h / 2]
  const inner  = 70
  const outer  = h / 2 - 30
  const turn   = 360 / (COLUMNS.length + SOURCES.length)
  const p      = (r: number, degrees: number): svg.Point => svg.polar(center, r, degrees)
  const wedge  = (from: number, to: number, a0: number, a1: number): string =>
    `M${svg.xy(p(from, a0))} L${svg.xy(p(to, a0))} A${svg.fmt(to)} ${svg.fmt(to)} 0 0 1 ${svg.xy(p(to, a1))} L${svg.xy(p(from, a1))} Z`
  let slot     = 0
  const spokes = SOURCES.flatMap(([, columns], g) => {
    const first = slot
    const made  = columns.map(column => {
      const angle = -90 + (slot + 0.5) * turn
      slot += 1
      const [a0, a1] = [angle - turn * 0.38, angle + turn * 0.38]
      return svg.el('path', { d: wedge(inner, outer, a0, a1), fill: pen.tile, opacity: 0.7 })
        + svg.el('path', { d: wedge(inner, inner + (outer - inner) * shareOf(column), a0, a1), fill: hueOf(g) })
    })
    slot += 1
    const [from, to] = [p(outer + 8, -90 + first * turn), p(outer + 8, -90 + (first + columns.length) * turn)]
    return [...made, svg.el('path', {
      'd'            : `M${svg.xy(from)} A${svg.fmt(outer + 8)} ${svg.fmt(outer + 8)} 0 0 1 ${svg.xy(to)}`,
      'fill'         : 'none',
      'stroke'       : hueOf(g),
      'stroke-width' : 3
    })]
  })
  const kx     = center[0] + outer + 40
  return [
    svg.circle(center, outer, { 'fill': 'none', 'stroke': pen.faint, 'stroke-dasharray': '2 4' }),
    ...spokes,
    said(String(catalog.length), [center[0], center[1] + 12], pen.ink, 46, 'title', 'middle'),
    caps('Gauges', [center[0], center[1] + 34], pen.quiet, { anchor: 'middle', size: 13 }),
    caps('Each spoke a column,', [kx, y + 30], pen.quiet, { size: 13 }),
    caps('as long as its share', [kx, y + 50], pen.quiet, { size: 13 }),
    ...SOURCES.map(([source, columns], g) => {
      const share = Math.round(columns.reduce((sum, column) => sum + shareOf(column), 0) / columns.length * 100)
      return svg.el('rect', { fill: hueOf(g), height: 14, rx: 2, width: 14, x: kx, y: y + 96 + g * 64 - 12 })
        + said(sourceName(source), [kx + 24, y + 96 + g * 64], pen.ink, 18)
        + caps(`${columns.length} ${columns.length === 1 ? 'column' : 'columns'} · ${share}% held`, [kx + 24, y + 96 + g * 64 + 22], pen.quiet, { size: 13 })
    })
  ].join('')
}
