import credited                    from '../../../rendered/credits.json' with { type: 'json' }
import { HUES, type Kind }         from '../../data/credits.ts'
import { HOLDINGS, JOINS, TABLES } from '../../data/holdings.ts'
import * as svg                    from '@tidemark/kit/drawing'
import { DATA }                    from '../../sandbox/schemas.ts'
import { PLATE }                   from '../../schedule/ring.ts'
import { JOINED, ROWS }            from '../../tables/drawings.ts'
import { lifted }                  from '../frame/ink.ts'
import * as kit                    from '../frame/kit.ts'

type Table = (typeof TABLES)[number]

/**
 * Where a table's threads meet the hubs, the middle of the keys it carries,
 * which sorts each table to the side its threads run straightest from.
 */
const middle = (table: Table): number => table.keys.reduce((sum, key) => sum + JOINS.indexOf(key), 0) / table.keys.length

/**
 * The Shared Key as the three keys as hubs down the middle, each under its
 * mark, the tables in a column either side threaded to every key they carry
 * in that key's hue, the one table that carries none standing apart.
 */
export const keyed: kit.Drawing = ([x, y, w, h], context) => {
  const { letters: { caps, said }, pen } = context
  const hue    = [pen.gauge, pen.pulse, pen.pass]
  const cx     = x + w / 2
  const hy     = (k: number): number => y + h * (0.17 + k * 0.33)
  const loose  = TABLES.filter(table => table.keys.length === 0)
  const sorted = TABLES.filter(table => table.keys.length > 0).toSorted((one, other) => middle(one) - middle(other))
  const sides  = [sorted.filter((_, k) => k % 2 === 0), [...sorted.filter((_, k) => k % 2 === 1), ...loose]]
  const spots  = sides.flatMap((list, s) => list.map((table, k) => ({
    at    : [s ? x + w - 214 : x + 214, y + 24 + k * (h - 48) / (list.length - 1)] as svg.Point,
    left  : s === 0,
    table : table
  })))
  const named  = (table: Table, at: svg.Point, fill: string, anchor: 'end' | 'start'): string =>
    said(table.title, at, fill, table.code ? 18 * 0.86 : 18, table.code ? 'numerals' : 'text', anchor)
  const lines  = spots.flatMap(({ at, left, table }) => table.keys.map(key => {
    const k = JOINS.indexOf(key)
    const from: svg.Point = [at[0] + (left ? 12 : -12), at[1] - 5]
    const to: svg.Point   = [cx + (left ? -32 : 32), hy(k)]
    const turn            = (from[0] + to[0]) / 2
    return svg.el('path', {
      'd'              : `M${svg.xy(from)} C${svg.xy([turn, from[1]])} ${svg.xy([turn, to[1]])} ${svg.xy(to)}`,
      'fill'           : 'none',
      'stroke'         : hue[k]!,
      'stroke-opacity' : 0.8,
      'stroke-width'   : 2.2
    })
  }))
  return [
    ...lines,
    ...JOINS.map((key, k) => svg.circle([cx, hy(k)], 30, { 'fill': pen.tile, 'stroke': hue[k]!, 'stroke-width': 2.4 })
      + kit.rooted(JOINED[key]!, [cx - 17, hy(k) - 17, 34, 34], context, `hub-${key}`)
      + said(key, [cx, hy(k) + 52], pen.ink, 16, 'numerals', 'middle')),
    ...spots.map(({ at, left, table }) =>
      svg.circle([at[0] + (left ? 12 : -12), at[1] - 5], 4, { fill: table.keys.length > 0 ? pen.ink : 'none', stroke: table.keys.length > 0 ? 'none' : pen.quiet })
      + named(table, [at[0] + (left ? -4 : 4), at[1]], table.keys.length > 0 ? pen.ink : pen.quiet, left ? 'end' : 'start')
      + (table.keys.length > 0 ? '' : caps('No key', [at[0] + 4, at[1] + 22], pen.quiet, { size: 13 })))
  ].join('')
}

/**
 * The tables the pass schedule ships, in the order its data names them, and
 * the holding they belong to.
 */
const RAIL     = DATA['schedule.json'].tables.map(table => TABLES.find(one => one.title === table.split('/').at(-1))!)
const SCHEDULE = HOLDINGS.find(holding => holding.key === 'schedule')!

/**
 * The Tables It Ships as the schedule that writes them on the left, its name
 * and the subcommand that builds it, and from it a branch to each table on
 * the right, each table under the drawing of one of its rows.
 */
export const rail: kit.Drawing = ([x, y, , h], context) => {
  const { letters: { caps, said, setting, widthOf }, pen } = context
  const sx   = x + 214
  const tx   = x + 300
  const each = h / RAIL.length
  const cy   = y + h / 2
  return [
    kit.tile([x, cy - 92, 200, 184], pen.tile, pen.faint),
    caps('Written by', [x + 18, cy - 60], pen.quiet, { size: 13 }),
    ...setting(SCHEDULE.name, 'title', { max: 30, min: 20, most: 2, width: 170 }).lines
      .map((line, k) => said(line, [x + 18, cy - 24 + k * 32], pen.ink, 28, 'title')),
    said(`tidemark ${DATA['schedule.json'].command}`, [x + 18, cy + 66], pen.pass, 14, 'numerals'),
    ...RAIL.map((table, k) => {
      const ty   = y + each * (k + 0.5)
      const name = table.title.replace('.parquet', '')
      return svg.el('path', {
        'd'              : `M${svg.xy([sx - 14, cy])} C${svg.xy([sx + 50, cy])} ${svg.xy([tx - 50, ty])} ${svg.xy([tx - 6, ty])}`,
        'fill'           : 'none',
        'stroke'         : pen.trace,
        'stroke-opacity' : 0.6,
        'stroke-width'   : 2
      })
        + svg.circle([tx - 6, ty], 4, { fill: pen.trace })
        + kit.tile([tx, ty - each / 2 + 5, 150, each - 10], pen.tile, pen.faint, 8)
        + kit.rooted(ROWS[table.schema]!, [tx + 10, ty - each / 2 + 13, 130, each - 26], context, `branch-${name}`)
        + said(name, [tx + 168, ty - 4], pen.ink, 20, 'numerals')
        + said('.parquet', [tx + 168 + widthOf(name, 'numerals', 20), ty - 4], pen.quiet, 20, 'numerals')
        + caps(`${table.columns} columns`, [tx + 168, ty + 20], pen.quiet, { size: 13 })
    })
  ].join('')
}

/**
 * The Credits as their wall, three kinds across and two down, each kind's
 * name in its hue over a rule of the same hue, then a fine ink frame holding
 * its sources by short name and year, the Coastlines frame holding the
 * shore of the gulf beneath them.
 */
export const credits: kit.Drawing = ([x, y, w, h], { letters: { caps, said }, pen }) => {
  const gap     = 28
  const across  = (w - gap * 2) / 3
  const down    = (h - gap) / 2
  const grouped = Map.groupBy(credited.sources, source => source.kind)
  return credited.kinds.map((kind, k) => {
    const [fx, fy] = [x + (k % 3) * (across + gap), y + Math.floor(k / 3) * (down + gap)]
    const hue      = lifted(HUES[kind as Kind])
    const sources  = grouped.get(kind) ?? []
    const under    = fy + 54 + sources.length * 26
    const shore    = kind === 'Coastlines'
      ? svg.el('svg', { height: svg.fixed(fy + down - 10 - under, 2), viewBox: `0 0 ${PLATE.width} ${PLATE.height}`, width: svg.fixed(across - 20, 2), x: svg.fixed(fx + 10, 2), y: svg.fixed(under, 2) }, [
        svg.el('path', { 'd': PLATE.shore, 'fill': 'none', 'stroke': hue, 'stroke-linejoin': 'round', 'stroke-width': 1.6 })
      ])
      : ''
    return [
      caps(kind, [fx, fy + 14], hue, { size: 14 }),
      svg.el('path', { 'd': svg.level(fy + 24, fx, fx + across), 'stroke': hue, 'stroke-width': 2 }),
      svg.el('rect', { 'fill': 'none', 'height': svg.fixed(down - 34, 2), 'stroke': pen.ink, 'stroke-width': 1.2, 'width': svg.fixed(across, 2), 'x': svg.fixed(fx, 2), 'y': svg.fixed(fy + 34, 2) }),
      ...sources.map((source, s) => said(`${source.short} ${source.year}`, [fx + 12, fy + 60 + s * 26], pen.ink, 16, 'text', 'start')),
      shore
    ].join('')
  }).join('')
}
