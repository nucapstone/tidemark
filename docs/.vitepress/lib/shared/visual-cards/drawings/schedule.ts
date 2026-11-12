import { median } from 'd3-array'

import { DAY }           from '../../common/dates.ts'
import * as svg          from '@tidemark/kit/drawing'
import { mix }           from '../../preview/elements.ts'
import { START }         from '../../schedule/calendar.ts'
import * as net          from '../../schedule/reach.ts'
import { footOf }        from '../../schedule/passes.ts'
import { PLATE }         from '../../schedule/ring.ts'
import * as schedule     from '../../schedule/schedule.ts'
import * as kit          from '../frame/kit.ts'

/**
 * The cycle's length in days, the median from one cycle's start to the next.
 */
const LENGTH = median(schedule.CYCLES.slice(1).map((one, at) => one.start - schedule.CYCLES[at]!.start))! / DAY
/**
 * Each pass that covers a gauge, on the day of the cycle it comes over, read
 * off every look due from it, beside the places it rings, in the order the
 * cycle brings them.
 */
const PASSES = [...new Set(schedule.PLACES.flatMap(place => place.numbers))].map(number => ({
  day    : median(schedule.PLACES.flatMap(place => place.looks.filter(look => look.pass_number === number)
    .map(look => (look.time - schedule.CYCLES.findLast(one => one.start <= look.time)!.start) / DAY)))!,
  number : number,
  places : schedule.PLACES.filter(place => place.numbers.includes(number))
})).toSorted((one, other) => one.day - other.day)

/**
 * The Network as the front page's own clock unrolled: the days of the cycle as
 * a ruler with each pass's pin on it, and from each pin the lines fanning down
 * to the places it rings, the coast laid out straight from west to east
 * beneath, each place ringed once for each pass.
 */
export const cycle: kit.Drawing = ([x, y, w, h], context) => {
  const { letters: { caps, said }, pen } = context
  const { PLACES } = schedule
  const ry    = y + 58
  const by    = y + h - 92
  const left  = x + 14
  const right = x + w - 14
  const dx    = (day: number): number => left + day / LENGTH * (right - left)
  const px    = (at: number): number => left + 10 + at * (right - left - 20) / (PLACES.length - 1)
  const lines = PASSES.flatMap(({ day, places }) => places.map(place => {
    const from: svg.Point = [dx(day), ry + 8]
    const to: svg.Point   = [px(PLACES.indexOf(place)), by - 4 - 4 * place.numbers.length]
    const bend            = (to[1] - from[1]) * 0.55
    return svg.el('path', {
      'd'              : `M${svg.xy(from)} C${svg.xy([from[0], from[1] + bend])} ${svg.xy([to[0], to[1] - bend])} ${svg.xy(to)}`,
      'fill'           : 'none',
      'stroke'         : pen.pass,
      'stroke-opacity' : 0.3,
      'stroke-width'   : 1.3
    })
  }))
  const ruler = [
    kit.rule(ry, left, right, pen.quiet, { 'stroke-width': 1.4 }),
    ...svg.range(0, Math.floor(LENGTH), 1).map(day => svg.el('path', { d: svg.plumb(dx(day), ry - (day % 7 ? 5 : 10), ry), stroke: pen.quiet })),
    ...[0, 7, 14].map(day => caps(`Day ${day}`, [dx(day) + 4, ry - 16], pen.quiet, { size: 13 })),
    ...PASSES.map(({ day, number }, k) =>
      svg.circle([dx(day), ry], 5.5, { fill: pen.pass }) + said(String(number), [dx(day), ry + 28 + k % 2 * 16], pen.ink, 13, 'numerals', 'middle'))
  ]
  const coast = PLACES.map((place, at) => place.numbers.length > 0
    ? kit.ringed([px(at), by], place.numbers.length, 3.5, 4, pen.pass, 1.4)
    : kit.haloed([px(at), by], 6, pen.quiet))
  const [west, east] = [PLACES[0]!, PLACES.at(-1)!]
  return [
    ...lines, ...ruler,
    kit.rule(by + 28, left, right, pen.faint),
    kit.marked(context, PLACES.map((place, at) => [place.kind, [px(at), by], 0.7] as const)),
    ...coast,
    said(kit.short(west), [left, by + 54], pen.ink, 16), caps('West', [left, by + 76], pen.quiet, { size: 13 }),
    said(kit.short(east), [right, by + 54], pen.ink, 16, 'text', 'end'), caps('East', [right, by + 76], pen.quiet, { anchor: 'end', size: 13 }),
    caps(`${PLACES.length} places, one ring for each pass`, [(left + right) / 2, by + 54], pen.quiet, { anchor: 'middle', size: 13 })
  ].join('')
}

/**
 * The swath's band about a place, its gap beneath the satellite and its far
 * edge, in meters.
 */
const { inner: INNER, outer: OUTER } = schedule.SWATH
/**
 * The place most passes cover, its sides under the passes that cover it,
 * nearest the track first, and where it falls on the plate.
 */
const CLOSE = schedule.PLACES.toSorted((one, other) => other.numbers.length - one.numbers.length)[0]!
const SIDES = CLOSE.sides.filter(schedule.covering)
  .toSorted((one, other) => Math.abs(one.cross_track_distance) - Math.abs(other.cross_track_distance))
const AT    = PLATE.place(CLOSE)

const km = (meters: number): string => `${meters / 1000}`

/**
 * The plate about the place most passes cover, laid into `box` through
 * `view`: the water and the coast, the band a pass's track must run through to
 * cover the place washed in Apricot, its gap beneath the satellite left dark,
 * and each covering pass's track drawn across the band with the line square
 * from the place to it.
 */
function banded(
  { ground, pen } : kit.Context,
  [x, y, wide, h] : svg.Box,
  view            : svg.Box,
  tracks          : readonly { foot: svg.Point, track: readonly svg.Point[] }[]
): string {
  const scale = h / view[3]
  const inner = PLATE.reach(CLOSE.latitude, INNER)
  const outer = PLATE.reach(CLOSE.latitude, OUTER)
  const round = (radius: number): string => svg.polygon(svg.range(0, 359, 3).map(a => svg.polar(AT, radius, a)))
  return svg.el('svg', { height: h, overflow: 'hidden', preserveAspectRatio: 'xMidYMid slice', viewBox: view.map(value => svg.fixed(value, 2)).join(' '), width: wide, x, y }, [
      svg.el('rect', { fill: pen.water, height: view[3], width: view[2], x: view[0], y: view[1] }),
      svg.el('path', { 'd': PLATE.shore, 'fill': pen.land, 'fill-rule': 'evenodd', 'stroke': pen.shore, 'stroke-opacity': 0.5, 'stroke-width': 1 / scale }),
      svg.el('path', { 'd': `${round(outer)} ${round(inner)}`, 'fill': pen.pass, 'fill-rule': 'evenodd', 'opacity': 0.2 }),
      svg.circle(AT, outer, { 'fill': 'none', 'stroke': pen.pass, 'stroke-width': 1.6 / scale }),
      svg.circle(AT, inner, {
        'fill'             : mix(ground, pen.water, 0.6),
        'fill-opacity'     : 0.7,
        'stroke'           : pen.pass,
        'stroke-dasharray' : `${4 / scale} ${4 / scale}`,
        'stroke-width'     : 1.4 / scale
      }),
      ...tracks.map(({ track }) => svg.el('path', { 'd': svg.trail(track), 'fill': 'none', 'stroke': pen.ink, 'stroke-dasharray': `${7 / scale} ${5 / scale}`, 'stroke-width': 1.5 / scale })),
      ...tracks.map(({ foot }) => svg.el('path', { 'd': svg.trail([AT, foot]), 'stroke': pen.ink, 'stroke-opacity': 0.5, 'stroke-width': 1 / scale }))
    ])
}

/**
 * The Coverage Map as the ring that covers: round the place, the band a pass's
 * track must run through to cover it washed in Apricot, the gap beneath the
 * satellite inside it left dark, each covering pass's track drawn across the
 * band, its nearest point marked and lettered with its pass and distance, and
 * beside it the count of passes covering the place.
 */
export const ring: kit.Drawing = ([x, y, w, h], context) => {
  const { ground, letters: { figure, said, widthOf }, pen } = context
  const wide   = Math.min(w * 0.7, h * 1.15)
  const tall   = PLATE.reach(CLOSE.latitude, 74_000)
  const view: svg.Box = [AT[0] - tall * wide / h, AT[1] - tall, tall * 2 * wide / h, tall * 2]
  const scale  = h / view[3]
  const card   = ([px, py]: svg.Point): svg.Point => [x + (px - view[0]) * scale, y + (py - view[1]) * scale]
  const inner  = PLATE.reach(CLOSE.latitude, INNER)
  const outer  = PLATE.reach(CLOSE.latitude, OUTER)
  const tracks = SIDES.map(side => {
    const track = PLATE.tracks.get(side.pass_number)!
    return { foot: footOf(AT, track), side, track }
  })
  const near   = card(AT)
  const tags   = tracks.map(({ foot, side }) => {
    const end = card(foot)
    const out = svg.distance(end, near) || 1
    const at: svg.Point = [end[0] + (end[0] - near[0]) / out * 30, end[1] + (end[1] - near[1]) / out * 30]
    const one = `${side.pass_number}`
    const two = `${schedule.kilometers(side)} km`
    const lw  = Math.max(widthOf(one, 'numerals', 15), widthOf(two, 'numerals', 13)) + 16
    return svg.circle(end, 4, { 'fill': pen.pass, 'stroke': ground, 'stroke-width': 1.5 })
      + kit.tile([at[0] - lw / 2, at[1] - 20, lw, 42], ground, pen.faint, 6)
      + said(one, [at[0], at[1] - 2], pen.ink, 15, 'numerals', 'middle')
      + said(two, [at[0], at[1] + 15], pen.quiet, 13, 'numerals', 'middle')
  })
  const kx     = x + wide + 30
  const told   = ['A pass covers a place', 'when its track passes', `${km(INNER)} to ${km(OUTER)} km from it,`, 'through the ring and', 'clear of the gap.']
  return [
    banded(context, [x, y, wide, h], view, tracks),
    kit.tile([x, y, wide, h], 'none', pen.faint, 0),
    ...[[OUTER, outer, 18], [INNER, inner, -6]].map(([meters, radius, below]) => {
      const [bx, by] = card([AT[0], AT[1] - radius!])
      return said(`${km(meters!)} km`, [bx + 8, by + below!], pen.pass, 13, 'numerals')
    }),
    ...tags,
    kit.marked(context, [[CLOSE.kind, near, 1.6]]),
    figure(String(SIDES.length), ['Passes cover', kit.short(CLOSE)], [kx, y + 104], 104, pen.ink, pen.quiet, { hue: pen.pass }),
    kit.rule(y + 196, kx, x + w, pen.faint),
    ...told.map((line, k) => said(line, [kx, y + 236 + k * 26], pen.ink, 17, 'title'))
  ].join('')
}

/**
 * Every look due at the calendar's place in the order it came due, the looks
 * held and missing, and the passes they are due from.
 */
const LOOKS   = START.looks.toSorted((one, other) => one.time - other.time)
const HELD    = LOOKS.filter(look => look.seen).length
const MISSING = LOOKS.length - HELD
const LANES  = [...new Set(LOOKS.map(look => look.pass_number))].toSorted((one, other) => one - other)

/**
 * Looks Held and Missing as every cycle of the orbit a block of the gauge's
 * passes, one disc a look, the cycles running in rows as a page of a log runs,
 * so the few dashed rings stand out of the whole record.
 */
export const calendar: kit.Drawing = ([x, y, w, h], { letters: { caps, figure, said }, pen }) => {
  const { CYCLES } = schedule
  const across = 19
  const rows   = Math.ceil(CYCLES.length / across)
  const head   = 150
  const label  = 46
  const block  = (w - label) / across
  const tall   = (h - head) / rows
  const dot    = Math.min(block * 0.2, 7)
  const laneY  = (top: number, k: number): number => top + 16 + k * (tall - 62) / (LANES.length - 1)
  const blocks = CYCLES.map((one, k) => {
    const bx    = x + label + k % across * block
    const by    = y + head + Math.floor(k / across) * tall
    const first = k % across === 0
    return svg.el('rect', { fill: pen.tile, height: tall - 30, opacity: 0.6, rx: 5, width: block - 5, x: bx, y: by })
      + LOOKS.filter(look => schedule.cycleOf(look.time) === one.cycle).map(look => {
        const at: svg.Point = [bx + (block - 5) / 2, laneY(by, LANES.indexOf(look.pass_number))]
        return look.seen
          ? svg.circle(at, dot, { fill: pen.pass })
          : svg.circle(at, dot, { 'fill': 'none', 'stroke': pen.warm, 'stroke-dasharray': '2.5 2', 'stroke-width': 1.8 })
      }).join('')
      + (first || k === CYCLES.length - 1
        ? caps(`Cycle ${one.cycle}`, [first ? bx : bx + block - 5, by + tall - 10], pen.quiet, { anchor: first ? 'start' : 'end', size: 13 })
        : '')
  })
  const lanes  = svg.range(0, rows - 1, 1).flatMap(r => LANES.map((number, k) =>
    said(String(number), [x + label - 10, laneY(y + head + r * tall, k) + 4.5], pen.quiet, 13, 'numerals', 'end')))
  return [
    figure(String(HELD), [`Of ${LOOKS.length} looks held at ${START.title}`, `${MISSING} missing`], [x, y + 74], 84, pen.ink, pen.quiet),
    ...blocks, ...lanes
  ].join('')
}

/** What the place the lattice opens on reaches, and the gauges its walks pass through. */
const OPENED  = net.reachedOf(net.OPENING)
const THROUGH = new Set<schedule.Place>(OPENED.far.map(({ through }) => through))
/** Where the trellis stands one place and one pass along, across and down. */
const STEP = { pass: [28, 15], place: [14, 16] } as const

/** A run of the trellis's straight lines through `points`. */
const strand = (points: readonly svg.Point[], stroke: string, width: number, opacity = 1): string =>
  svg.el('path', { 'd': svg.trail(points), 'fill': 'none', stroke, 'stroke-linejoin': 'round', 'stroke-opacity': opacity, 'stroke-width': width })

/**
 * The knot at `spot` where pass `number` covers `place`, the place held and its
 * walks' gauges in Apricot, and each anchor a walk ends on ringed in it.
 */
function knot({ gauge, ink, pass: walked }: kit.Context['pen'], place: schedule.Place, number: number, spot: svg.Point): string {
  if (place === net.OPENING) return svg.circle(spot, 7.5, { fill: walked })
  if (place.kind === 'retired') return svg.circle(spot, 4.5, { 'fill': 'none', 'stroke': gauge, 'stroke-width': 1.5 })
  if (place.kind === 'anchor') {
    const ended = OPENED.far.some(({ anchor, onward }) => anchor === place && onward === number)
    return svg.circle(spot, 6, { 'fill': gauge, 'stroke': ended ? walked : 'none', 'stroke-width': 3 })
  }
  return svg.circle(spot, THROUGH.has(place) ? 5 : 3.4, { fill: THROUGH.has(place) ? walked : ink })
}

/** The key to the trellis, its marks on the line at `kx`, its last baseline at `foot`. */
function trellisKey({ letters: { caps }, pen }: kit.Context, kx: number, foot: number): string[] {
  const rows = [
    ['Anchor', (y: number) => svg.circle([kx, y], 6, { fill: pen.gauge })],
    ['Retired', (y: number) => svg.circle([kx, y], 4.5, { 'fill': 'none', 'stroke': pen.gauge, 'stroke-width': 1.5 })],
    ['Target', (y: number) => svg.circle([kx, y], 3.4, { fill: pen.ink })],
    ['The walk', (y: number) => strand([[kx - 9, y], [kx + 9, y]], pen.pass, 3)]
  ] as const
  return rows.map(([word, mark], k) => mark(foot - (3 - k) * 24 - 5) + caps(word, [kx + 20, foot - (3 - k) * 24], pen.quiet, { size: 13 }))
}

/**
 * The Anchor Lattice as a trellis turned on its corner: a line for each place
 * from west to east and a line for each pass crossing it, a knot wherever the
 * pass covers the place, and in Apricot the walks out from the place one pass
 * number alone covers, along its pass to a gauge that pass shares, along that
 * gauge's other pass, and on to the anchors no pass of its own crosses.
 */
export const lattice: kit.Drawing = ([x, y, w, h], context) => {
  const { letters: { figure, said, setting }, pen } = context
  const { COVERED, NUMBERS, OPENING } = net
  const ax    = x + (NUMBERS.length - 1) * STEP.pass[0] + 34
  const at    = (row: number, pass: number): svg.Point =>
    [ax + row * STEP.place[0] - pass * STEP.pass[0], y + 34 + row * STEP.place[1] + pass * STEP.pass[1]]
  const row   = (place: schedule.Place): number => COVERED.indexOf(place)
  const col   = (number: number): number => NUMBERS.indexOf(number)
  const heads = COVERED.map((place, r) => {
    const [ex, ey] = at(r, -1)
    const tone     = place === OPENING ? pen.pass : place.kind === 'target' ? pen.ink : pen.gauge
    return { at: [ex + 7, ey] as svg.Point, kind: place.kind, name: said(kit.short(place), [ex + 19, ey + 5], tone, 14) }
  })
  const told  = setting(net.said(OPENED), 'title', { max: 22, min: 17, most: 5, width: 262 })
  return [
    ...COVERED.map((place, r) => strand([at(r, -1), at(r, NUMBERS.length - 1)], place.kind === 'target' ? pen.quiet : pen.gauge, 1, place.kind === 'target' ? 0.42 : 0.7)),
    ...NUMBERS.map((_, c) => strand([at(-0.6, c), at(COVERED.length - 1, c)], pen.trace, 1, 0.42)),
    ...OPENED.far.map(({ anchor, onward, pass, through }) => strand([
      at(row(OPENING), -1), at(row(OPENING), col(pass)), at(row(through), col(pass)), at(row(through), col(onward)), at(row(anchor), col(onward))
    ], pen.pass, 3)),
    ...COVERED.flatMap((place, r) => place.numbers.map(number => knot(pen, place, number, at(r, col(number))))),
    ...NUMBERS.map((number, c) => {
      const [ex, ey] = at(-0.6, c)
      return said(String(number), [ex - 5, ey - 3], number === OPENED.passes[0] ? pen.pass : pen.quiet, 14, 'numerals', 'end')
    }),
    kit.marked(context, heads.map(head => [head.kind, head.at, 0.6] as const)),
    ...heads.map(({ name }) => name),
    figure(String(OPENED.passes[0]), [`${kit.short(OPENING)}’s one pass`, 'Crosses no anchor'], [x + w, y + 66], 78, pen.ink, pen.quiet, { anchor: 'end', hue: pen.pass }),
    ...told.lines.map((one, k) => said(one, [x, y + h - 6 - (told.lines.length - 1 - k) * told.size * 1.28], pen.ink, told.size, 'title')),
    ...trellisKey(context, x + w - 142, y + h - 3)
  ].join('')
}
