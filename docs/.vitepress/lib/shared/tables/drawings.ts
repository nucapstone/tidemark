import { seaIn }      from '../drawing/drawings.ts'
import { beamWash }   from '../drawing/marks.ts'
import { filled, of } from '../drawing/paint.ts'
import { keyMark }    from '../gauges/coast.ts'
import * as svg       from '../svg.ts'

/**
 * The box every drawing of a row is set in.
 */
const ROW: svg.Box = [0, 0, 160, 90]
/**
 * The shore a row about one gauge stands on, the land above it.
 */
const SHORE = 'C130 26 112 14 92 22 S54 34 34 26 S8 30 0 34'

/**
 * The ground track a row of `GroundTrackSchema` follows, as the four points of
 * its cubic curve.
 */
const TRACK: readonly svg.Point[] = [[28, 4], [58, 30], [96, 56], [134, ROW[3] - 4]]

/**
 * The point the ground track reaches a share `t` of the way along its curve,
 * each of its four points weighed as a cubic Bezier curve weighs it.
 */
function along(t: number): svg.Point {
  const weights = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2, t ** 3]
  const axis    = (side: 0 | 1): number => TRACK.reduce((sum, point, at) => sum + weights[at]! * point[side], 0)
  return [axis(0), axis(1)]
}

/**
 * An icon of one join, drawn in a box twenty units across.
 */
const icon = (body: readonly string[]): string =>
  svg.root([0, 0, 20, 20], { 'aria-hidden': 'true', 'class': 'tr tm-keyed-icon' }, body)

/**
 * The water's surface across a row's box.
 */
const level = (x: number): number => 60 + 6 * Math.sin(x / 19) + 2 * Math.sin(x / 7 + 1)

/**
 * The ring every row's drawing sets round the one thing a row stands for.
 */
const one = (at: svg.Point, r = 9): string => svg.circle(at, r, { class: of('known') })

/**
 * A pass as the site's own glyph for it draws one, a dotted track at nadir
 * between the two edges of its swaths, `gap` either side of it.
 */
const pass = ([fromX, fromY]: svg.Point, [toX, toY]: svg.Point, gap: number): string[] => [
  svg.el('path', { class: of('track'), d: `M${fromX} ${fromY} L${toX} ${toY}` }),
  svg.el('path', { class: of('edge'), d: `M${fromX - gap} ${fromY} L${toX - gap} ${toY} M${fromX + gap} ${fromY} L${toX + gap} ${toY}` })
]

/**
 * A gauge as the site pins one, a target's ring or an anchor's cross on its seat.
 */
const pin = ([x, y]: svg.Point, anchor = false): string[] => [
  svg.circle([x, y], 5.5, { class: of('target') }),
  anchor
    ? svg.el('path', { class: of('anchor'), d: `${svg.level(y, x - 3.2, x + 3.2)} ${svg.plumb(x, y - 3.2, y + 3.2)}` })
    : svg.circle([x, y], 2, { class: of('pin') })
]

const row = (children: readonly string[]): string =>
  svg.root(ROW, { 'aria-hidden': 'true', 'class': 'tr tm-keyed-drawing' }, children)

const shore = (): string[] => [
  svg.el('path', { class: of('land'), d: `M0 0 H${ROW[2]} V18 ${SHORE} Z` }),
  svg.el('path', { class: of('ground'), d: `M${ROW[2]} 18 ${SHORE}` })
]

/**
 * What one row of each table the project keeps stands for, drawn in the site's
 * own marks, under the schema the table is checked against.
 */
export const ROWS: Readonly<Record<string, string>> = {
  CountSchema: row([...shore(), ...[25, 18, 11].map(r => svg.circle([80, 54], r, { class: of('edge') })), ...pin([80, 54])]),

  CycleSchema: row([
    svg.el('path', { class: of('rail'), d: svg.level(50, 8, ROW[2] - 8) }),
    svg.el('path', { class: of('tick-top'), d: svg.ticks([12, 57, 102, 147], 38, 24) }),
    svg.el('path', { class: of('known'), d: svg.level(50, 60, 99) }),
    one([57, 50], 7)
  ]),

  DistanceSchema: row([
    ...pass([40, 2], [56, ROW[3] - 2], 26),
    svg.el('line', { class: of('known'), x1: 56, x2: 112, y1: 50, y2: 50 }),
    svg.el('path', { class: of('arrow'), d: 'M50 50 L57 46.5 L57 53.5 Z' }),
    svg.el('path', { class: of('arrow'), d: 'M118 50 L111 46.5 L111 53.5 Z' }),
    ...pin([126, 50])
  ]),

  GroundTrackSchema: row([
    svg.el('path', { class: of('track'), d: `M${svg.xy(TRACK[0]!)} C${TRACK.slice(1).map(svg.xy).join(' ')}` }),
    ...[0, 1, 2, 3, 4, 5, 6].map(i => svg.circle(along(i / 6), 2.4, { class: of('pin') })),
    one(along(0.5))
  ]),

  LookSchema: row([
    ...pin([22, 48]),
    svg.el('path', { class: of('rail'), d: svg.level(48, 42, ROW[2] - 8) }),
    ...[56, 82, 108, 134].map((x, i) => svg.circle([x, 48], 4.4, { class: of(i === 2 ? 'target' : 'half') })),
    one([82, 48])
  ]),

  MeansSchema: row([
    ...seaIn(ROW, level, 3),
    svg.el('path', { class: of('rail'), d: svg.level(22, 8, ROW[2] - 8) }),
    svg.el('path', { class: of('tick-top'), d: svg.ticks([40, 120], 12, 20) }),
    svg.el('path', { class: of('known'), d: svg.level(60, 40, 120) }),
    one([80, 60])
  ]),

  SampleSchema: svg.scoped(row([
    svg.el('defs', {}, [beamWash(2, level(80))]),
    svg.el('path', { class: of('swath'), d: `M80 2 L26 ${ROW[3]} H134 Z`, fill: filled('beam') }),
    ...seaIn(ROW, level, 3),
    ...[-2, -1, 0, 1, 2].flatMap(i => [0, 1].map(j => svg.circle([80 + i * 11 + j * 5.5, 66 + j * 10], 2.2, { class: of('half') }))),
    svg.circle([91, 66], 2.6, { class: of('edge') }),
    one([91, 66], 8),
    ...pin([66, level(66) - 12])
  ]), 'sample'),

  SeriesSchema: row([...seaIn(ROW, level, 3), ...[14, 34, 54, 74, 94, 114, 134, 154].map(x => svg.circle([x, level(x)], 2.8, { class: of('bead') })), one([94, level(94)])]),

  StationSchema: row([...shore(), ...pin([30, 46], true), ...pin([82, 50]), ...pin([136, 42]), one([82, 50], 11)])
}

/**
 * The mark each column the tables join on wears: a gauge as the site's chart
 * pins it, the craft from the Data Sources scene on the loop it repeats for a
 * cycle, and the craft looking down its two swaths for a pass.
 */
export const JOINED: Readonly<Record<string, string>> = {
  cycle_number: icon([
    svg.el('path', { class: 'tm-keyed-loop', d: 'M16.9 8.2 A7 7 0 1 1 13.2 3.8' }),
    svg.el('path', { class: 'tm-keyed-arrow', d: 'M12.4 1.6 L15.4 4.1 L11.8 5.6 Z' }),
    svg.el('rect', { class: 'tm-keyed-craft', height: 3.2, rx: 0.8, width: 5, x: 7.5, y: 7.6 }),
    svg.el('path', { class: 'tm-keyed-wing', d: 'M5.6 9.2 H7.5 M12.5 9.2 H14.4' })
  ]),

  pass_number: icon([
    svg.el('path', { class: 'tm-keyed-beam', d: 'M10 5.6 L3.4 15.6 L7.4 15.6 Z M10 5.6 L16.6 15.6 L12.6 15.6 Z' }),
    svg.el('path', { class: 'tm-keyed-strip', d: 'M2.4 16.8 H8.2 M11.8 16.8 H17.6' }),
    svg.el('rect', { class: 'tm-keyed-craft', height: 3.2, rx: 0.8, width: 5, x: 7.5, y: 2.2 }),
    svg.el('path', { class: 'tm-keyed-wing', d: 'M5.6 3.8 H7.5 M12.5 3.8 H14.4' })
  ]),

  station: keyMark('target')
}
