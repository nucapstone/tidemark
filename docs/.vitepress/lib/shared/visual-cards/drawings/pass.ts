import { formatHex, interpolate } from 'culori'
import { quantile }               from 'd3-array'

import * as kept                                                                    from '../../data/products.ts'
import { craft, swaths }                                                            from '../../drawing/marks.ts'
import * as svg                                                                     from '@tidemark/kit/drawing'
import { DEFAULTS, PASS, RESAMPLES, SAMPLES, type Sample, cell, reduced, selected } from '../../heights/pass.ts'
import { SPAN }                                                                     from '../../schedule/schedule.ts'
import * as shape                                                                   from '../../schedule/swath.ts'
import * as found                                                                   from '../../schedule/window.ts'
import { type Context, type Drawing, inked, marked, rule, short, tile }             from '../frame/kit.ts'

/**
 * The samples within reach of the gauge and those the reduction keeps, the
 * one height it reduces them to, and how far the kept heights spread about it.
 */
const { usable: USABLE, within: WITHIN } = selected(DEFAULTS)
const KEEPS  = new Set(USABLE)
const INSIDE = new Set(WITHIN)
const MIDDLE = reduced(USABLE, DEFAULTS.reduction, RESAMPLES).height
const SPREAD = quantile(USABLE, 0.75, one => Math.abs(one.height - MIDDLE))!
/**
 * The surfaces the samples within reach lie over that the reduction leaves
 * out, as the product names them.
 */
const LEFT   = [...new Set(WITHIN.filter(one => !KEEPS.has(one)).map(one => one.surface.replaceAll('_', ' ')))]
const COUNT  = new Intl.NumberFormat('en-US')
/**
 * How many kilometers the products' card runs across.
 */
const MAPPED = 7

/**
 * A color `share` of the way along `stops`, mixed in sRGB.
 */
const along = (stops: readonly string[], share: number): string =>
  formatHex(interpolate([...stops], 'rgb')(svg.clamp(share)))

const kilometers = (value: number): string => `${value / 1000} km`
const meters     = (value: number): string => `${value.toFixed(2).replace('-', '−')} m`

/**
 * Reducing a Pass as every sample brought to one height: a disc reaching the
 * pass's whole ten kilometers, every sample faint, those within the
 * reduction's reach lit and toned by height, the few it leaves out ringed,
 * and down the side each step's count, from the samples in the pass to those
 * within reach, to those it keeps, and to the one height, each tied to the
 * ring it counts.
 */
export const pass: Drawing = ([x, y, w, h], context) => {
  const { id, letters: { figure, widthOf }, pen } = context
  const radius = Math.min(h / 2 - 6, (w - 250) / 2)
  const middle: svg.Point = [x + radius + 2, y + h / 2]
  const scale  = radius / PASS.radius
  const inner  = DEFAULTS.radius * scale
  const kx     = middle[0] + radius + 44
  const size   = Math.min(46, (x + w - kx - 16) / widthOf(meters(MIDDLE), 'title', 1))
  const at     = ([east, north]: svg.Point): svg.Point => [middle[0] + east * scale, middle[1] - north * scale]
  const toneOf = (height: number): string => along([pen.cold, pen.mid, pen.warm], (svg.clamp((height - MIDDLE) / SPREAD, -1, 1) + 1) / 2)
  const filled = (one: Sample): svg.Attributes => KEEPS.has(one)
    ? { fill: toneOf(one.height) }
    : { fill: pen.faint, opacity: INSIDE.has(one) ? 0.9 : 0.32 }
  const steps  = [
    { at: y + 58, ring: radius, value: SAMPLES.length, words: ['In the pass,', `within ${kilometers(PASS.radius)}`] },
    { at: y + 176, ring: inner, value: WITHIN.length, words: [`Within ${kilometers(DEFAULTS.radius)},`, 'the reach'] },
    { at: y + 294, ring: 0, value: USABLE.length, words: ['Kept, over water', `${WITHIN.length - USABLE.length} left out over`, LEFT.join(' or ')] }
  ]
  const tie    = (ring: number, top: number): string => {
    const angle = Math.asin(svg.clamp((top - 14 - middle[1]) / Math.max(ring, 1), -0.95, 0.95))
    const from: svg.Point = ring ? [middle[0] + ring * Math.cos(angle), middle[1] + ring * Math.sin(angle)] : middle
    return svg.el('path', { 'd': svg.trail([from, [kx - 12, top - 14]]), 'stroke': pen.quiet, 'stroke-dasharray': '2 3', 'stroke-opacity': 0.8 })
  }
  return [
    svg.el('clipPath', { id: id('samples') }, [svg.circle(middle, radius)]),
    svg.circle(middle, radius, { fill: pen.tile, opacity: 0.55 }),
    svg.el('g', { 'clip-path': `url(#${id('samples')})` }, SAMPLES.map(one => svg.el('path', { d: svg.polygon(cell(one).map(at)), ...filled(one) }))),
    svg.circle(middle, radius, { fill: 'none', stroke: pen.faint }),
    svg.circle(middle, inner, { 'fill': 'none', 'stroke': pen.ink, 'stroke-dasharray': '6 4', 'stroke-width': 2 }),
    ...WITHIN.filter(one => !KEEPS.has(one)).map(one => svg.circle(at([one.east, one.north]), 5, { 'fill': 'none', 'stroke': pen.ink, 'stroke-width': 1.4 })),
    marked(context, [['anchor', middle, 1.8]]),
    ...steps.map(({ at: top, ring, value, words }) => tie(ring, top) + figure(COUNT.format(value), words, [kx, top], size, pen.ink, pen.quiet)),
    svg.el('path', { d: svg.level(y + 414, kx, x + w), stroke: pen.faint }),
    figure(meters(MIDDLE), ['Their median,', 'one height'], [kx, y + 470], size, pen.ink, pen.quiet, { hue: pen.pass })
  ].join('')
}

/**
 * The Passes Kept as the water about the gauge on Level 3, each sample a dot
 * toned by its own value and a ring where Level 2 holds a sample and Level 3 no
 * good value, over how many kilometers the map runs.
 */
export const products: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const frame  = { km: MAPPED, tall: h - 100, wide: w }
  const radius = kept.radiusOf(kept.OPENS.grid, frame)
  const spot   = ([across, down]: svg.Point): svg.Point => [x + across, y + 50 + down]
  const middle = spot([frame.wide / 2, frame.tall / 2])
  return [
    ...kept.loneIn(frame).map(at => svg.circle(spot(at), radius, { fill: 'none', stroke: pen.quiet })),
    ...kept.inFrame(kept.OPENS, frame)
      .filter(({ at }) => kept.isClear(at, radius, frame))
      .map(({ at, step }) => svg.circle(spot(at), radius, {
        fill: along([pen.cold, pen.mid, pen.warm], step / kept.STEPS)
      })),
    svg.circle(middle, 9, { 'fill': pen.tile, 'stroke': pen.ink, 'stroke-width': 2.4 }),
    svg.circle(middle, 2.6, { fill: pen.ink }),
    caps(kept.named(kept.GAUGE), [middle[0], middle[1] - 18], pen.ink, { anchor: 'middle', size: 13 }),
    caps(`Pass ${kept.NUMBER} as ${kept.OPENS.name} holds it`, [x, y + 30], pen.ink, { size: 13 }),
    rule(y + h - 30, x, x + w, pen.faint),
    caps(`${MAPPED} km across`, [x, y + h - 6], pen.quiet, { size: 13 })
  ].join('')
}

/**
 * Finding the Window as the pass unrolled straight, every length to one scale:
 * the two half swaths running the length of the drawing about the gap, the
 * probes along the middle of each lit where they count, the stretch within
 * reach of a gauge, and round it the one window the search reads, with the
 * positions read to find it set along the foot against those of the whole pass.
 */
export const search: Drawing = ([x, y, w, h], context) => {
  const { id, letters: { caps, figure, widthOf }, pen } = context
  const { GAUGES, INNER, MIDDLE: PROBED, PROBES, RUN, SEARCH, STRETCH, WINDOW, counted } = found
  const perKm  = w / (STRETCH.to - STRETCH.from)
  const center = y + 226
  const spot   = (run: number, across: number): svg.Point => [x + (run - STRETCH.from) * perKm, center + across * perKm]
  const band   = (from: number, to: number, near: number, far: number): svg.Box =>
    [...spot(from, near), (to - from) * perKm, (far - near) * perKm]
  const halves = [[-SEARCH.outer, -INNER], [INNER, SEARCH.outer]] as const
  const box    = band(WINDOW.from, WINDOW.to, -WINDOW.left, WINDOW.right)
  const foot   = y + h - 62
  const read   = w * SEARCH.read.found / SEARCH.read.whole
  const worth  = `About ${SEARCH.read.found} MB`
  const kx     = x + w - 248
  const row    = (k: number): number => foot - 74 + k * 24
  const key    = [
    ['Probes that count', svg.circle([kx + 11, row(0) - 5], 3.4, { fill: pen.pass })],
    ['The run they find', tile([kx, row(1) - 11, 22, 12], pen.pulse, 'none', 2, { 'fill-opacity': 0.4 })],
    [`Within ${SEARCH.near} km of a gauge`, tile([kx, row(2) - 11, 22, 12], pen.pass, 'none', 2, { 'fill-opacity': 0.55 })]
  ] as const
  return [
    svg.el('clipPath', { id: id('reach') }, GAUGES.map(gauge => svg.circle(spot(gauge.along, gauge.across), SEARCH.near * perKm))),
    ...halves.map(([near, far]) => tile(band(STRETCH.from, STRETCH.to, near, far), pen.tile, pen.faint, 4)),
    ...halves.map(([near, far]) => tile(band(RUN.from, RUN.to, near, far), pen.pulse, 'none', 0, { 'fill-opacity': 0.14 })),
    svg.el('g', { 'clip-path': `url(#${id('reach')})` }, halves.map(([near, far]) =>
      tile(band(WINDOW.from, WINDOW.to, near, far), pen.pass, 'none', 0, { 'fill-opacity': 0.55 }))),
    rule(center, x, x + w, pen.quiet, { 'stroke-dasharray': '10 6' }),
    ...[-PROBED, PROBED].flatMap(across => PROBES.map(run => svg.circle(spot(run, across), counted(run) ? 2.2 : 1.4, { fill: counted(run) ? pen.pass : pen.quiet }))),
    tile(box, pen.ink, pen.ink, 2, { 'fill-opacity': 0.05, 'stroke-width': 2.4 }),
    ...GAUGES.map(gauge => svg.circle(spot(gauge.along, gauge.across), 4.5, { 'fill': pen.ink, 'stroke': pen.tile, 'stroke-width': 1.6 })),
    figure(worth, [], [x, y + 56], 66, pen.ink, pen.quiet),
    caps(`Read to find pass ${SEARCH.moved.pass}’s window`, [x + widthOf(worth, 'title', 66) + 18, y + 30], pen.pass, { size: 14 }),
    caps(`Against about ${SEARCH.read.whole} MB across the whole pass`, [x + widthOf(worth, 'title', 66) + 18, y + 52], pen.quiet, { size: 14 }),
    caps('The window', [box[0] + box[2], box[1] - 8], pen.ink, { anchor: 'end', size: 13 }),
    caps('The track', [x + 8, center - 6], pen.quiet, { size: 12 }),
    ...key.map(([word, mark], k) => mark + caps(word, [kx + 32, row(k)], pen.quiet, { size: 13 })),
    tile([x, foot, w, 26], pen.tile, pen.faint, 4),
    tile([x, foot, read, 26], pen.pass, 'none', 4),
    caps('Positions read', [x, foot + 50], pen.pass, { size: 13 }),
    caps('Positions across the pass', [x + w, foot + 50], pen.quiet, { anchor: 'end', size: 13 })
  ].join('')
}

/**
 * The gauges the pass most of them share covers, from its left edge to its
 * right, and how many of them sit on its left.
 */
const SEATS = shape.BY_NUMBER.get(shape.BUSIEST)!.seats
const LEFTS = SEATS.filter(({ km }) => km < 0).length
/**
 * The width of each strip of tint across the swath in kilometers, the middle
 * of each strip, the settings making the most of the error at one of them, and
 * the pixels one unit of the sketch's error stands.
 */
const STRIP   = 2.5
const STRIPS  = [-1, 1].flatMap(side => svg.range(shape.INNER, shape.OUTER - STRIP, STRIP).map(from => side * (from + STRIP / 2)))
const LEADING = shape.SETTINGS.filter(setting => STRIPS.some(km => shape.leadAt(km, shape.OPENING) === setting))
const UNIT    = 150

/**
 * The swath seen end on: its middle, the level of the water, how far across a
 * distance off the track falls, and how high the known shape stands there.
 */
interface Section {
  across : (km: number) => number
  level  : number
  lift   : (km: number) => number
  middle : number
}

const hueAt = ({ paints: { slots } }: Context, km: number): string => slots[shape.leadAt(km, shape.OPENING)!.slot]

/**
 * Each strip of the known shape, off the level water up or down to the shape,
 * in the hue of the setting making the most of it, and the shape's edge over
 * each half swath.
 */
const shaped = (context: Context, { across, level, lift }: Section): string[] => [
  ...STRIPS.map(km => {
    const [near, far] = [km - STRIP / 2, km + STRIP / 2]
    return svg.el('path', {
      'd'            : svg.polygon([[across(near), level], [across(near), lift(near)], [across(far), lift(far)], [across(far), level]]),
      'fill'         : hueAt(context, km),
      'fill-opacity' : 0.78
    })
  }),
  ...[-1, 1].map(side => svg.el('path', {
    'd'               : svg.trail(svg.sampled(shape.INNER, shape.OUTER, 2, km => lift(side * km)).map(([km, top]) => [across(side * km), top] as const)),
    'fill'            : 'none',
    'stroke'          : context.pen.ink,
    'stroke-linejoin' : 'round',
    'stroke-width'    : 2.4
  }))
]

/**
 * Each gauge read off the shape at its own distance and combed down to its
 * name, the left half's gauges beneath the left of the drawing and the right
 * half's beneath its right: the leaders, the readings, the marks, the names.
 */
function combed(context: Context, { across, lift, middle }: Section, [x, , w]: svg.Box, comb: number): string[][] {
  const { letters: { said }, pen } = context
  const names = comb + 36
  const footOf = (k: number): number => k < LEFTS
    ? svg.lerp(x + 76, middle - 16, k / (LEFTS - 1))
    : svg.lerp(middle + 44, x + w - 6, (k - LEFTS) / (SEATS.length - LEFTS - 1))
  const parts = SEATS.map(({ km, place }, k) => {
    const [at, top, foot] = [across(km), lift(km), footOf(k)]
    return {
      dot  : svg.circle([at, top], 5, { 'fill': hueAt(context, km), 'stroke': pen.ink, 'stroke-width': 1.4 }),
      line : svg.el('path', {
        'd'              : `M${svg.xy([at, top])} V${svg.fmt(comb - 12)} C${svg.xy([at, comb + 14])} ${svg.xy([foot, comb + 2])} ${svg.xy([foot, names - 14])}`,
        'fill'           : 'none',
        'stroke'         : pen.trace,
        'stroke-opacity' : 0.5,
        'stroke-width'   : 1.2
      }),
      mark : [place.kind, [foot, names - 4], 0.62] as const,
      name : svg.el('g', { transform: `rotate(-52 ${svg.xy([foot, names + 12])})` }, [said(short(place), [foot, names + 12], pen.ink, 15, 'text', 'end')])
    }
  })
  return [parts.map(({ line }) => line), [...parts.map(({ dot }) => dot), marked(context, parts.map(({ mark }) => mark)), ...parts.map(({ name }) => name)]]
}

/**
 * The Error Itself as the swath seen end on: the craft looking down either side
 * of its gap, where the two beams land the error the shape sets there rising
 * and falling off the level water, and each gauge the pass covers read off the
 * shape at its own real distance, combed down to its name.
 */
export const swath: Drawing = ([x, y, w, h], context) => {
  const { letters: { caps, figure }, paints: { slots }, pen } = context
  const middle = x + w / 2
  const scale  = (w - 40) / (2 * shape.OUTER)
  const level  = y + 212
  const across = (km: number): number => middle + km * scale
  const lift   = (km: number): number => level - shape.errorAt(km, shape.OPENING) * UNIT
  const beams  = swaths(middle, y + 34, { nadir: shape.INNER * scale, reach: (shape.OUTER - shape.INNER) * scale }, () => level)
  const halfway = across((shape.INNER + shape.OUTER) / 2)
  const [leaders, read] = combed(context, { across, level, lift, middle }, [x, y, w, h], y + 342)
  const kx     = x + w - 156
  return [
    ...beams.map(({ wedge }) => svg.el('path', { d: wedge, fill: pen.pass, opacity: 0.1 })),
    ...leaders!,
    ...shaped(context, { across, level, lift, middle }),
    rule(level, x, x + w, pen.quiet, { 'stroke-dasharray': '6 5', 'stroke-width': 1.2 }),
    ...beams.map(({ edge }) => svg.el('path', { 'd': svg.trail(edge), 'stroke': pen.pass, 'stroke-width': 2 })),
    ...read!,
    inked(context, [craft([middle, y])]),
    figure(String(shape.BUSIEST), ['One pass, one shape', `${SEATS.length} gauges read it`], [x, y + 62], 70, pen.ink, pen.quiet, { hue: pen.pass }),
    caps('Most of the error', [kx, y + 13], pen.quiet, { size: 13 }),
    ...LEADING.map((setting, k) => tile([kx, y + 26 + k * 24, 22, 12], slots[setting.slot], 'none', 2)
      + caps(setting.name, [kx + 32, y + 37 + k * 24], pen.ink, { size: 13 })),
    caps('Sizes illustrative, not measured', [x + w, y + 45 + 24 * LEADING.length], pen.quiet, { anchor: 'end', size: 12 }),
    caps('Raises the water', [x, level - 10], pen.quiet, { size: 13 }),
    caps('Lowers it', [halfway, level + 32], pen.quiet, { anchor: 'middle', size: 13 }),
    caps('Gap', [middle, level + 22], pen.quiet, { anchor: 'middle', size: 13 }),
    caps(SPAN, [halfway, level - 10], pen.pass, { anchor: 'middle', size: 13 })
  ].join('')
}
