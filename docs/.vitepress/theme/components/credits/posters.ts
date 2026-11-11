import * as svg                  from '@tidemark/kit/drawing'
import { geoMercator, geoPath } from 'd3-geo'

import { SENSOR }          from '../../../lib/shared/drawing/marks.ts'
import type { Kind }       from '../../../lib/shared/data/credits.ts'
import { SHORE, thinning } from '../../../lib/shared/gauges/map/coast.ts'

/**
 * The box every poster is drawn in.
 */
export const BOX: svg.Box = [0, 0, 320, 300]

/**
 * The outline every filled part of a poster takes, an ink line two pixels
 * wide at any size the poster is drawn.
 */
const OUTLINED = 'stroke-ink stroke-2 unscaled'
/**
 * The paint of each part of a poster, one fine ink line on paper, the kind's
 * hue only in its tint and its wash and on the lines that matter, such as the
 * shore, a ring, or the gulf's shallowest depth, and a border dashed in ink.
 * The tint, the wash, and the gulf's outer depths take a smaller share of the
 * hue on the dark page.
 */
const PAINT = {
  edge  : 'pen-ink stroke-2 unscaled dash-border',
  ink   : `fill-ink ${OUTLINED}`,
  line  : 'pen-hue stroke-2 unscaled',
  paper : `fill-raised ${OUTLINED}`,
  rod   : `raised-fill-ink/12 ${OUTLINED}`,
  tint  : `raised-fill-hue/42 dark:raised-fill-hue/26 ${OUTLINED}`,
  wash  : `raised-fill-hue/18 dark:raised-fill-hue/9 ${OUTLINED}`
} as const
/**
 * Each depth step of the gulf off its shore, the shallowest in the kind's
 * hue, each as wide as its stroke, over which the land is laid.
 */
const BANDS = [
  { class: 'raised-stroke-hue/18 dark:raised-stroke-hue/9 fill-none motion-safe:group-data-playing:animate-poster-b3', width: 58 },
  { class: 'raised-stroke-hue/42 dark:raised-stroke-hue/26 fill-none motion-safe:group-data-playing:animate-poster-b2', width: 36 },
  { class: 'pen-hue motion-safe:group-data-playing:animate-poster-b1', width: 16 }
] as const

type Paint = keyof typeof PAINT

/**
 * A rectangle in one paint.
 */
const box = (x: number, y: number, across: number, down: number, paint: Paint, rx = 0): string =>
  svg.el('rect', { class: PAINT[paint], height: down, width: across, x, y, ...rx ? { rx } : {} })

/**
 * A disc in one paint.
 */
const dot = (at: svg.Point, r: number, paint: Paint): string => svg.circle(at, r, { class: PAINT[paint] })

/**
 * A closed shape in one paint.
 */
const shape = (points: readonly svg.Point[], paint: Paint): string =>
  svg.el('path', { class: PAINT[paint], d: svg.polygon(points) })

/**
 * A straight stroke `width` wide with square ends, as a filled shape.
 */
function bar(from: svg.Point, to: svg.Point, width: number, paint: Paint): string {
  const normal = Math.atan2(to[1] - from[1], to[0] - from[0]) / svg.DEGREE + 90
  return shape([svg.polar(from, width / 2, normal), svg.polar(to, width / 2, normal), svg.polar(to, width / 2, normal + 180), svg.polar(from, width / 2, normal + 180)], paint)
}

/**
 * A group of parts that moves as one, under the classes moving it.
 */
const moving = (motion: string, parts: readonly string[], attributes: svg.Attributes = {}): string =>
  svg.el('g', { class: motion, ...attributes }, parts)

/**
 * A band of water from `y` to the poster's foot, its top a run of crests
 * `length` apart, so a shift by one length lands on itself.
 */
function wave(y: number, length: number, height: number, paint: Paint): string {
  const from   = -2 * length
  const crests = Math.ceil((BOX[2] + 4 * length) / length)
  const top    = Array.from({ length: crests }, () => `q${svg.fmt(length / 4)} ${svg.fmt(-height)} ${svg.fmt(length / 2)} 0 t${svg.fmt(length / 2)} 0`)
  return svg.el('path', { class: PAINT[paint], d: `M${svg.xy([from, y])} ${top.join(' ')} V${svg.fmt(y + 400)} H${svg.fmt(from)} Z` })
}

/**
 * The gauge, its deck and piling over the ruled staff, its sensor hanging
 * from the deck over its cone of sound, between three waves that drift apart
 * while it plays.
 */
function gauge(): string {
  const ticks = svg.range(112, 208, 16).map((y, at) => box(234, y, at % 2 ? 12 : 7, 4, 'ink'))
  return [
    moving('motion-safe:group-data-playing:animate-poster-w1', [wave(214, 80, 9, 'paper')]),
    shape([[84, 156], [112, 156], [150, 226], [46, 226]], 'paper'),
    moving('motion-safe:group-data-playing:animate-poster-w2', [wave(238, 104, 11, 'wash')]),
    box(24, 84, 272, 15, 'ink'),
    box(214, 99, 20, 201, 'ink'),
    ...ticks,
    box(92, 99, 12, 10, 'ink'),
    svg.el('path', { class: PAINT.tint, d: `M0 0 ${SENSOR}`, transform: 'translate(68 108) scale(3)' }),
    moving('motion-safe:group-data-playing:animate-poster-w3', [wave(264, 128, 12, 'tint')])
  ].join('')
}

/**
 * The craft over the curve of the water, its two panels turned out from its
 * bus and its swaths falling either side of its track, the whole pass
 * crossing the poster once while it plays.
 */
function craft(): string {
  const span   = 52 * 2.25
  const panels = [-1, 1].map(side => svg.el('rect', {
    class     : PAINT.tint,
    height    : 76,
    rx        : 3,
    transform : `rotate(${side * 12} ${svg.fmt(160 + side * span)} 88)`,
    width     : 30,
    x         : svg.fmt(160 + side * span - 15),
    y         : 50
  }))
  const wedges = [-1, 1].map(side => shape([[160 + side * 8, 126], [160 + side * 150, 262], [160 + side * 36, 262], [160 + side * 4, 126]], 'wash'))
  const track  = svg.range(142, 256, 16).map(y => dot([160, y], 3, 'ink'))
  return [
    svg.el('path', { class: PAINT.wash, d: 'M-20 300V258Q160 226 340 258V300Z' }),
    svg.el('path', { class: PAINT.tint, d: 'M-20 300V280Q160 256 340 280V300Z' }),
    moving('motion-safe:group-data-playing:animate-poster-pass', [
      ...wedges,
      ...track,
      box(160 - span, 84, 2 * span, 8, 'ink'),
      ...panels,
      box(138, 66, 44, 44, 'ink', 4),
      box(148, 76, 24, 24, 'tint', 2),
      shape([[150, 110], [170, 110], [178, 126], [142, 126]], 'ink')
    ])
  ].join('')
}

/**
 * One double arrow from `top` down to `foot`, which while it plays shrinks
 * up toward the line it hangs from and grows back, its lower head riding the
 * shaft's end, under `motions`, the arrow's own, its shaft's, and its lower
 * head's.
 */
function arrow(x: number, top: number, foot: number, motions: readonly [string, string, string]): string {
  const head  = (y: number, toward: number): string => shape([[x - 12, y + toward * 14], [x + 12, y + toward * 14], [x, y]], 'ink')
  const rise  = Math.round((foot - top - 14) * 0.55)
  return svg.el('g', { class: motions[0], style: `--tm-poster-rise: var(--tm-space-${rise})` }, [
    moving(`origin-top transform-fill ${motions[1]}`, [box(x - 4, top + 12, 8, foot - top - 24, 'ink')]),
    head(top, 1),
    moving(motions[2], [head(foot, -1)])
  ])
}

/**
 * The three surfaces a height is read from, the ellipsoid's arc, the geoid's
 * swell, and the tide's level, with the offsets between them as double
 * arrows, the tide's line drawing itself in again while it plays as the
 * arrows down from it shrink and grow back.
 */
function surfaces(): string {
  const swell = svg.range(0, 4, 1).map(at => `Q${-10 + 80 * at + 40} ${at % 2 ? 136 : 184} ${-10 + 80 * at + 80} 160`).join(' ')
  const side  = [
    'motion-safe:group-data-playing:animate-poster-side-arm',
    'motion-safe:group-data-playing:animate-poster-side',
    'motion-safe:group-data-playing:animate-poster-side-tip'
  ] as const
  return [
    svg.el('path', { class: PAINT.wash, d: 'M-10 300V246Q160 196 330 246V300Z' }),
    svg.el('path', { class: PAINT.tint, d: `M-10 160 ${swell} V214H-10Z` }),
    arrow(70, 76, 150, side),
    arrow(250, 76, 150, side),
    moving('motion-safe:group-data-playing:animate-poster-trace', [svg.el('path', { class: PAINT.edge, d: svg.level(70, -10, 330) })]),
    arrow(160, 166, 219, [
      'motion-safe:group-data-playing:animate-poster-center-arm',
      'motion-safe:group-data-playing:animate-poster-center',
      'motion-safe:group-data-playing:animate-poster-center-tip'
    ])
  ].join('')
}

/**
 * The survey mark, the struck disk with its cross on its leg and foot over
 * the dashed datum, which sends a ring out while it plays as the dashes step
 * one place.
 */
function mark(): string {
  const center: svg.Point = [160, 116]
  const arms   = [0, 90, 180, 270].map(degrees => bar(svg.polar(center, 24, degrees), svg.polar(center, 62, degrees), 14, 'ink'))
  const dashes = svg.range(-44, 400, 44).map(x => box(x, 270, 26, 8, 'ink'))
  return [
    moving('motion-safe:group-data-playing:animate-poster-dash', dashes),
    box(148, 190, 24, 72, 'ink'),
    box(122, 254, 76, 12, 'ink'),
    moving('origin-center transform-fill opacity-0 motion-safe:group-data-playing:animate-poster-ring', [
      svg.circle(center, 88, { class: PAINT.line })
    ]),
    dot(center, 84, 'tint'),
    dot(center, 70, 'paper'),
    ...arms,
    dot(center, 11, 'ink')
  ].join('')
}

/**
 * The folded paper map in four panels, a coastline in the kind's hue across
 * the folds over a tinted sea and a border dashed inland, the outer panels
 * sliding in over the middle ones and out again while it plays.
 */
function folded(): string {
  const folds = [24, 92, 160, 228, 296]
  const tops  = [56, 84, 56, 84, 56]
  const along = (x: number, base: number): number => {
    const at = Math.min(Math.floor((x - 24) / 68), 3)
    return base + tops[at]! + (tops[at + 1]! - tops[at]!) * (x - folds[at]!) / 68 - 56
  }
  const motions = ['motion-safe:group-data-playing:animate-poster-fold-in', '', '', 'motion-safe:group-data-playing:animate-poster-fold-out']
  return motions.map((motion, at) => {
    const [x0, x1, t0, t1] = [folds[at]!, folds[at + 1]!, tops[at]!, tops[at + 1]!]
    const coast            = svg.sampled(x0, x1, 4, x => along(x, 150 + 22 * Math.sin(x / 26)))
    const border           = svg.sampled(x0, x1, 8, x => along(x, 100 - 10 * Math.cos(x / 30)))
    return moving(motion, [
      shape([[x0, t0], [x1, t1], [x1, t1 + 172], [x0, t0 + 172]], at % 2 ? 'rod' : 'paper'),
      shape([...coast, [x1, t1 + 172], [x0, t0 + 172]], 'wash'),
      svg.el('path', { class: PAINT.line, d: svg.trail(coast) }),
      svg.el('path', { class: PAINT.edge, d: svg.trail(border) })
    ])
  }).join('')
}

/**
 * The Gulf of Maine from 71 to 66.5 degrees west, its northern edge at 45.55
 * degrees north, each point nearer than `gap` to the last one kept left out,
 * the sea's depth steps standing off the shore and swelling one after another
 * while it plays.
 */
function gulf(gap = 2.4): string {
  const projection = geoMercator().scale(BOX[2] / (4.5 * svg.DEGREE)).translate([0, 0])
  const [left, top] = projection([-71, 45.55])!
  projection.translate([-left, -top]).clipExtent([[-60, -60], [BOX[2] + 60, BOX[3] + 60]])
  const thin = thinning(gap)
  const land = geoPath({ stream: out => projection.stream(thin.stream(out)) }).digits(1)(SHORE)!
  return [
    ...BANDS.map(band => svg.el('path', { 'class': band.class, 'd': land, 'stroke-width': band.width })),
    svg.el('path', { class: PAINT.paper, d: land })
  ].join('')
}

/**
 * Each kind's poster, under the kind's name.
 */
export const POSTERS: Readonly<Record<Kind, () => string>> = {
  'Coastlines'   : folded,
  'Datums'       : surfaces,
  'Gauges'       : gauge,
  'Satellites'   : craft,
  'Seafloor'     : gulf,
  'Survey Marks' : mark
}
