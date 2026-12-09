import * as svg               from '@tidemark/kit/drawing'
import { mean, pairs, range } from 'd3-array'

import * as marks  from '../drawing/marks.ts'
import * as paint  from '../drawing/paint.ts'
import { keyMark } from '../gauges/map/pins.ts'

/**
 * An icon of one join, drawn in a box twenty units across.
 */
const icon = (body: readonly string[]): string =>
  svg.root([0, 0, 20, 20], { 'aria-hidden': 'true', 'class': 'tr', 'overflow': 'visible' }, body)

/**
 * The mark each column the tables join on wears: a gauge as the site's chart
 * pins it, the craft from the Data overview's scene on the loop it repeats for
 * a cycle, and the craft looking down its two swaths for a pass.
 */
export const JOINED: Readonly<Record<string, string>> = {
  cycle_number: icon([
    svg.el('path', { class: paint.of('joined-loop'), d: 'M16.73 8.07 A7 7 0 1 1 13.07 3.71' }),
    svg.el('path', { class: paint.of('joined-arrow'), d: 'M12.27 1.51 L15.27 4.01 L11.67 5.51 Z' }),
    svg.el('rect', { class: paint.of('joined-craft'), height: 3.2, rx: 0.8, width: 5, x: 7.5, y: 8.4 }),
    svg.el('path', { class: paint.of('joined-wing'), d: 'M5.6 10 H7.5 M12.5 10 H14.4' })
  ]),

  pass_number: icon([
    svg.el('path', { class: paint.of('joined-beam'), d: 'M10 5.6 L3.4 15.6 L7.4 15.6 Z M10 5.6 L16.6 15.6 L12.6 15.6 Z' }),
    svg.el('path', { class: paint.of('joined-strip'), d: 'M2.4 16.8 H8.2 M11.8 16.8 H17.6' }),
    svg.el('rect', { class: paint.of('joined-craft'), height: 3.2, rx: 0.8, width: 5, x: 7.5, y: 2.2 }),
    svg.el('path', { class: paint.of('joined-wing'), d: 'M5.6 3.8 H7.5 M12.5 3.8 H14.4' })
  ]),

  station: keyMark('target')
}

/**
 * The box every row's drawing is drawn in, across and down.
 */
const [W, H] = [160, 90]

/**
 * The water's surface across a row's drawing, a long swell under a short one.
 */
const level = (x: number): number => 60 + 6 * Math.sin(x / 19) + 2 * Math.sin(x / 7 + 1)

/**
 * The water under its surface, painted as the site paints the sea.
 */
const tide = (): string[] => [
  svg.el('path', { class: paint.of('sea'), d: `${svg.trail(svg.sampled(0, W, 3, level))} V${H} H0 Z` }),
  svg.el('path', { class: paint.of('trace'), d: svg.trail(svg.sampled(0, W, 3, level)) })
]

/**
 * The ring a drawing sets around the one thing a row of its table is.
 */
const one = (at: svg.Point, r = 9): string => svg.circle(at, r, { class: paint.of('known') })

/**
 * A gauge's pin at `at`, crossed where it is an anchor.
 */
const pin = (at: svg.Point, anchor = false): string[] => [
  svg.circle(at, 5.5, { class: paint.of('target') }),
  anchor
    ? svg.el('path', { class: paint.of('anchor'), d: `M${at[0] - 3.2} ${at[1]} H${at[0] + 3.2} M${at[0]} ${at[1] - 3.2} V${at[1] + 3.2}` })
    : svg.circle(at, 2, { class: paint.of('pin') })
]

/**
 * The shore along the drawing's top, its land above the line the coast draws.
 */
const COAST = 'C130 26 112 14 92 22 S54 34 34 26 S8 30 0 34'
const shore = (): string[] => [
  svg.el('path', { class: paint.of('land'), d: `M0 0 H${W} V18 ${COAST} Z` }),
  svg.el('path', { class: paint.of('ground'), d: `M${W} 18 ${COAST}` })
]

/**
 * A pass as the site's pass glyph draws it, a dotted track at nadir between
 * the two edges of its swaths, `gap` either side of it.
 */
const pass = (from: svg.Point, to: svg.Point, gap: number): string[] => [
  svg.el('path', { class: paint.of('track'), d: `M${svg.xy(from)} L${svg.xy(to)}` }),
  svg.el('path', {
    class : paint.of('edge'),
    d     : `M${svg.xy([from[0] - gap, from[1]])} L${svg.xy([to[0] - gap, to[1]])} M${svg.xy([from[0] + gap, from[1]])} L${svg.xy([to[0] + gap, to[1]])}`
  })
]

/**
 * The cubic curve a pass's nadir track runs down the drawing along, as its
 * start, its two control points, and its end.
 */
const CURVE = [[28, 4], [58, 30], [96, 56], [134, H - 4]] as const

/**
 * The point `CURVE` reaches at `t`, from its start at 0 to its end at 1.
 */
function along(t: number): svg.Point {
  const [p0, p1, p2, p3] = CURVE
  const at = (axis: 0 | 1): number =>
    (1 - t) ** 3 * p0[axis] + 3 * (1 - t) ** 2 * t * p1[axis] + 3 * (1 - t) * t ** 2 * p2[axis] + t ** 3 * p3[axis]
  return [at(0), at(1)]
}

/**
 * The points a pass's nadir track runs through, evenly spaced in `t` along
 * `CURVE`.
 */
const TRACK = range(7).map(step => along(step / 6))

/**
 * Where each month along the tide begins and ends, a tick at each.
 */
const MONTHS = [6, 30, 54, 78, 102, 126, 150]

/**
 * The height a month's mean is drawn at, the mean of the water's surface from
 * `from` to `to` lifted clear of the water.
 */
const monthly = (from: number, to: number): number => mean(svg.sampled(from, to, 1, level), ([, y]) => y)! - 20

/**
 * The air's temperature through a day and a night, between the highest and
 * the lowest reading NOAA expects at a station.
 */
const warmth = (x: number): number => 45 + 14 * Math.sin(x / 22)

/**
 * Where a reading along `warmth` is taken, the one past the highest expected
 * reading flagged.
 */
const [READINGS, FLAGGED] = [range(14, 160, 14), 98]

/**
 * A drawing of one row of a table, its marks painted as every drawing's are.
 */
const row = (children: readonly string[]): string =>
  svg.root([0, 0, W, H], { 'aria-hidden': 'true', 'class': 'tr' }, children)

/**
 * A nadir track curving down the drawing, a point on each of its lines, the
 * one a row is ringed.
 */
const NADIR = row([
  svg.el('path', { class: paint.of('track'), d: `M${svg.xy(CURVE[0])} C${CURVE.slice(1).map(svg.xy).join(' ')}` }),
  ...TRACK.map(at => svg.circle(at, 2.4, { class: paint.of('pin') })),
  one(TRACK[3]!)
])

/**
 * A pass's swath wash over the water, its samples across both halves, the one
 * a row is ringed, beside the gauge it falls within reach of.
 */
const SAMPLE = row([
  svg.el('defs', {}, [marks.beamWash(2, level(80))]),
  svg.el('path', { class: paint.of('swath'), d: `M80 2 L26 ${H} H134 Z`, fill: paint.filled('beam') }),
  ...tide(),
  ...[-2, -1, 0, 1, 2].flatMap(across => [0, 1].map(down => svg.circle([80 + across * 11 + down * 5.5, 66 + down * 10], 2.2, { class: paint.of('half') }))),
  svg.circle([91, 66], 2.6, { class: paint.of('edge') }),
  one([91, 66], 8),
  ...pin([66, level(66) - 12])
])

/**
 * What one row of each table is, drawn under the name of the schema the table
 * is checked against: a gauge among the gauges on the coast, a reading on the
 * tide, a month's mean level among its neighbors' above it, a sample of a pass
 * beside a gauge, a gauge ringed by the passes covering it, a cycle between its
 * ticks, a gauge's distance across a pass's track, a line of a nadir track,
 * and one cycle's look at a gauge, each but the distance ringed.
 */
export const ROWS: Readonly<Record<string, string>> = {
  AirSchema         : row([
    ...[22, 68].map(y => svg.el('path', { class: paint.of('tick-top'), d: svg.level(y, 8, W - 8) })),
    ...READINGS.filter(x => x !== FLAGGED).map(x => svg.circle([x, warmth(x)], 2.8, { class: paint.of('bead') })),
    svg.circle([FLAGGED, 12], 4.4, { class: paint.of('target') }),
    one([FLAGGED, 12], 8)
  ]),
  CountSchema       : row([...shore(), ...[25, 18, 11].map(r => svg.circle([80, 54], r, { class: paint.of('edge') })), ...pin([80, 54])]),
  CycleSchema       : row([
    svg.el('path', { class: paint.of('rail'), d: svg.level(50, 8, W - 8) }),
    ...[12, 57, 102, 147].map(x => svg.el('path', { class: paint.of('tick-top'), d: svg.plumb(x, 38, 62) })),
    svg.el('path', { class: paint.of('known'), d: svg.level(50, 60, 99) }),
    one([57, 50], 7)
  ]),
  DistanceSchema    : row([
    ...pass([40, 2], [56, H - 2], 26),
    svg.el('line', { class: paint.of('known'), x1: 56, x2: 112, y1: 50, y2: 50 }),
    svg.el('path', { class: paint.of('arrow'), d: 'M50 50 L57 46.5 L57 53.5 Z' }),
    svg.el('path', { class: paint.of('arrow'), d: 'M118 50 L111 46.5 L111 53.5 Z' }),
    ...pin([126, 50])
  ]),
  GroundTrackSchema : NADIR,
  LookSchema        : row([
    ...pin([22, 48]),
    svg.el('path', { class: paint.of('rail'), d: svg.level(48, 42, W - 8) }),
    ...[56, 82, 108, 134].map((x, index) => svg.circle([x, 48], 4.4, { class: paint.of(index === 2 ? 'target' : 'half') })),
    one([82, 48])
  ]),
  MeansSchema       : row([
    ...tide(),
    ...MONTHS.map(x => svg.el('path', { class: paint.of('tick-top'), d: svg.plumb(x, 34, 46) })),
    ...pairs(MONTHS).map(([from, to], index) => svg.el('path', {
      class : paint.of(index === 2 ? 'known' : 'tick-top'),
      d     : svg.level(monthly(from, to), from + 3, to - 3)
    })),
    one([66, monthly(54, 78)], 7)
  ]),
  SampleSchema      : SAMPLE,
  SeriesSchema      : row([...tide(), ...[14, 34, 54, 74, 94, 114, 134, 154].map(x => svg.circle([x, level(x)], 2.8, { class: paint.of('bead') })), one([94, level(94)])]),
  StationSchema     : row([...shore(), ...pin([30, 46], true), ...pin([82, 50]), ...pin([136, 42]), one([82, 50], 11)]),
  TrackSchema       : NADIR
}
