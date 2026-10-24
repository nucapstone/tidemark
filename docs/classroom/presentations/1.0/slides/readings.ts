/**
 * Slide 3, One Number, Read Two Ways: the gauge and SWOT over one tide, the
 * addition drawn as it is said, h and d laid end to end as two bars over z's
 * bar of the same length, each read off the same tide as the live column
 * beside it, so the place they meet slides while their right end never leaves
 * z's, and the gap Dr. Baranes's comparison reads, which on her turn pushes the
 * sum past z's end by exactly that gap.
 */
import { swaths }            from '../../../../.vitepress/lib/shared/drawing/marks.ts'
import * as svg              from '../../../../.vitepress/lib/shared/svg.ts'
import { cubicInOut }        from '../../../../.vitepress/lib/shared/timing.ts'
import type { Scene, Slide } from '../../beats/scene.ts'
import { BOX, H }            from '../../stage/schemas.ts'
import { craft }             from '../../stage/site.ts'
import { heading, tag }      from '../../stage/type.ts'
import { type Gauge, SHORE, TIDE, tideGauge, tideShare } from './gauge.ts'
import * as lines            from './lines.ts'

/**
 * Where the sum in bars stands: its left end and its length, the middle of h
 * and d's row and of z's `below` it, and how thick each bar is.
 */
interface Bars {
  below  : number
  length : number
  thick  : number
  x0     : number
  y      : number
}

/**
 * The words that change on the turn: h + d = z, then Dr. Baranes's
 * comparison and what it reads, and whose it is.
 */
const FORMULAS = {
  whose: ['SWOT less the gauge, where z is surveyed', 'Dr. Baranes’s comparison'],

  sum: [
    ['h', 'tm-length-h'], [' + ', 'text-quiet'], ['d', 'tm-length-d'], [' = ', 'text-quiet'],
    ['z', 'tm-length-z']
  ],

  turn: [
    ['h', 'tm-length-h'], ['S', 'tm-length-h', true], [' − ', 'text-quiet'], ['h', 'tm-length-d'],
    ['g', 'tm-length-d', true]
  ]
} as const

/**
 * The gap between SWOT's reading and the gauge's at the column on her beat:
 * SWOT's h a tick `gap` above the water and the gauge's at the water, each
 * named beside it, and a bracket between them at `bx`; on the next beat the
 * same bracket climbs the column to stand between z and the z SWOT would give,
 * and on the last, the gap's size beside it.
 */
function gapAtColumn(sc: Scene, gauge: Gauge, bx: number): void {
  const { sensorY, x } = gauge
  const g              = TIDE.gap
  const low            = sc.g({}, gauge.top)
  const swot           = sc.el('line', { class: 'tk-tick tk-tick-h', x1: x - 24, x2: x + 24 }, low)
  const mark           = sc.el('line', { class: 'tk-tick tk-tick-d', x1: x - 24, x2: x + 24 }, low)
  const bracket        = lines.pointed(sc, 4, 'tk-bracket', low)
  const named          = (['S', 'g'] as const).map((sub, k) => {
    const group = sc.g({}, low)
    const role  = k ? 'tm-length-d' : 'tm-length-h'
    lines.formula(sc, x - 72, 9, [['h', role], [sub, role, true]], 36, 'tk-math tk-letter', group)
    const place = sc.svg.createSVGTransform()
    group.transform.baseVal.appendItem(place)
    return place
  })
  sc.at(4, low)
  const high  = sc.g({}, gauge.top)
  const climb = lines.pointed(sc, 4, 'tk-bracket', high)
  sc.el('line', {
    class : 'tk-tick tk-tick-h',
    x1    : x - 24,
    x2    : x + 24,
    y1    : sensorY - g,
    y2    : sensorY - g
  }, high)
  sc.at(5, high)
  const size  = sc.text(x + 92, 0, '10 cm', 'tk-label text-ink', {}, gauge.top)
  const sizeY = size.y.baseVal.getItem(0)
  sc.at(6, size)
  sc.tick(s => {
    const y               = gauge.water() + gauge.swell(x)
    swot.y1.baseVal.value = swot.y2.baseVal.value = y - g
    mark.y1.baseVal.value = mark.y2.baseVal.value = y
    named[0]!.setTranslate(0, y - g)
    named[1]!.setTranslate(0, y)
    lines.brace(bracket, bx, y - g, y)
    const top = svg.lerp(y - g, sensorY - g, s.p(5, 1.2, 0.2, cubicInOut))
    lines.brace(climb, bx, top, top + g)
    sizeY.value = y - g / 2 + 7
  })
}

/**
 * The sum in bars: h and d laid end to end as bars of their colors over z's
 * bar of the same length, the column on its side, NAVD 88 at the left and the
 * sensor at the right, and on her turn SWOT's h runs a gap longer and pushes
 * the sum past z's end by that gap, which the next beat brackets.
 */
function sumBars(sc: Scene, gauge: Gauge, x0: number, length: number, y: number): void {
  const g     = TIDE.gap * length / gauge.z
  const thick = 36
  const group = sc.g()
  const hRow  = sc.g({}, group)
  const hBar  = sc.el('rect', { class: 'tk-bar-h', height: thick, width: 0, x: x0, y: y - thick / 2 }, hRow)
  const hName = sc.text(0, y - thick / 2 - 18, 'h', 'tk-math-l tk-mid tm-length-h', {}, hRow)
  sc.at(1, hRow)
  const extra = sc.el('rect', {
    class  : 'tk-bar-extra',
    height : thick - 3,
    width  : 0,
    x      : 0,
    y      : y - thick / 2 + 1.5
  }, group)
  sc.at(4, extra)
  const dRow  = sc.g({}, group)
  const dBar  = sc.el('rect', { class: 'tk-bar-d', height: thick, width: 0, x: 0, y: y - thick / 2 }, dRow)
  const plus  = sc.text(0, y - thick / 2 - 18, '+', 'tk-math-l tk-mid tk-op text-quiet', {}, dRow)
  const dName = sc.text(0, y - thick / 2 - 18, 'd', 'tk-math-l tk-mid tm-length-d', {}, dRow)
  sc.at(2, dRow)
  zBar(sc, group, { below: y + 96, length, thick, x0, y })
  const [top, end] = [y - thick / 2 - 8, x0 + length]
  const over       = sc.el('polyline', {
    class  : 'tk-bracket',
    points : `${end},${top + 8} ${end},${top} ${end + g},${top} ${end + g},${top + 8}`
  }, group)
  sc.at(5, over)
  sc.at(6, sc.text(end + g / 2, y - thick / 2 - 30, '10 cm', 'tk-label tk-mid text-ink', {}, group))
  sc.tick(s => {
    const h                   = tideShare() * length
    const more                = g * s.p(4, 1.1, 0, cubicInOut)
    hBar.width.baseVal.value  = h
    extra.x.baseVal.value     = x0 + h
    extra.width.baseVal.value = more
    dBar.x.baseVal.value      = x0 + h + more
    dBar.width.baseVal.value  = length - h
    hName.x.baseVal.getItem(0).value = x0 + h / 2
    plus.x.baseVal.getItem(0).value  = x0 + h + more
    dName.x.baseVal.getItem(0).value = x0 + h + more + (length - h) / 2
  })
}

/**
 * The three places a gap at a low-cost gauge could come from, each named beside
 * its part of the drawing on the last beat: SWOT, the survey that set z, and
 * the gauge itself.
 */
function suspects(sc: Scene, places: readonly (readonly [string, number, number, string])[]): void {
  places.forEach(([words, x, y, anchor], k) => {
    const named                 = sc.text(x, y, words, `tk-label tk-suspect ${anchor}`)
    named.style.transitionDelay = `${k * 650}ms`
    sc.at(6, named, 'rise')
  })
}

/**
 * SWOT over the sea at `at`, its two half swaths reaching the water between
 * `clip`'s two edges on h's beat, each wedge and its edge drawn once through
 * the points the site's swaths sample along the sea, every frame moving only
 * their heights.
 */
function swotOver(
  sc    : Scene,
  gauge : Gauge,
  at    : readonly [number, number],
  clip  : readonly [number, number]
): void {
  const sat = craft(sc.svg, 1.1)
  sat.setAttribute('transform', `translate(${at[0]} ${at[1]})`)
  const id = sc.id('bc')
  svg.node('rect', {
    height : H,
    width  : clip[1] - clip[0],
    x      : clip[0],
    y      : 0
  }, svg.node('clipPath', { id }, sc.svg))
  const beams = sc.g({ 'clip-path': `url(#${id})` })
  sc.svg.insertBefore(beams, gauge.group.nextSibling)
  sc.at(1, beams)
  const crown = at[1] + 20
  const wash  = svg.node('linearGradient', {
    gradientUnits : 'userSpaceOnUse',
    id            : `${id}w`,
    x1            : 0,
    x2            : 0,
    y1            : crown,
    y2            : gauge.water()
  }, sc.defs)
  svg.node('stop', { class: 'tk-beam-stop', offset: 0, style: 'stop-opacity: 0' }, wash)
  svg.node('stop', { class: 'tk-beam-stop', offset: 1, style: 'stop-opacity: 0.2' }, wash)
  const points = swaths(at[0], crown, { nadir: 60, reach: 300 }, gauge.swell).flatMap(({ edge }, index) => {
    const line   = lines.pointed(sc, edge.length, 'tk-beam-edge', beams)
    const wedge  = sc.el('polygon', { fill: `url(#${id}w)` }, beams)
    const apex   = wedge.points.appendItem(sc.svg.createSVGPoint())
    apex.x       = at[0] + (index ? 4 : -4)
    apex.y       = crown
    return edge.map(([x], k) => {
      const corner = wedge.points.appendItem(sc.svg.createSVGPoint())
      corner.x     = line[k]!.x = x
      return { corner, edge: line[k]!, x }
    })
  })
  sc.tick(() => {
    const y = gauge.water()
    for (const { corner, edge, x } of points) corner.y = edge.y = y + gauge.swell(x)
  })
}

/**
 * One slot of words that changes on the turn: h + d = z with the first
 * question on z's beat, then Dr. Baranes's comparison, what it reads, and
 * whose it is in its place on her beat, the one dissolving as the other comes
 * in.
 */
function turnSlot(sc: Scene, x: number, y: number): void {
  const question = sc.g()
  lines.formula(sc, x, y, FORMULAS.sum, 48, 'tk-math-l', question)
  sc.text(x + 236, y - 4, 'Our first question: find z.', 'tk-lede text-ink', {}, question)
  sc.at(3, question)
  sc.until(4, question)
  const turn = sc.g()
  lines.formula(sc, x, y, FORMULAS.turn, 48, 'tk-math-l', turn)
  sc.lines(x + 236, y - 20, FORMULAS.whose, 'tk-small tk-whose', 34, turn)
  sc.at(4, turn)
}

/**
 * z's bar under the sum, `below` it and of the sum's length, NAVD 88 at its
 * left and the sensor at its right, with a dotted line where the bars end,
 * coming in on z's beat.
 */
function zBar(sc: Scene, parent: Element, { below, length, thick, x0, y }: Bars): void {
  const row = sc.g({}, parent)
  const end = x0 + length
  sc.el('rect', { class: 'tk-bar-z', height: thick, width: length, x: x0, y: below - thick / 2 }, row)
  sc.text(x0 + length / 2, below + thick / 2 + 50, 'z', 'tk-math-l tk-mid tm-length-z', {}, row)
  sc.el('line', {
    class : 'tk-ends',
    x1    : end,
    x2    : end,
    y1    : y - thick / 2 - 14,
    y2    : below + thick / 2 + 14
  }, row)
  sc.text(end + 30, (y + below) / 2 + 14, '=', 'tk-math-l tk-op text-quiet', {}, row)
  sc.text(x0, below + thick / 2 + 40, 'NAVD 88', 'tk-label text-cashmere-text', {}, row)
  sc.text(end, below + thick / 2 + 40, 'Sensor', 'tk-label tk-end', {}, row)
  sc.at(3, row)
}

/**
 * Slide 3, One Number, Read Two Ways, in seven beats.
 */
export const READINGS: Slide = {
  beats : [
    'The water and the datum', 'h from orbit', 'd from the gauge', 'z, the sum', 'Her comparison',
    'How far off z would be', 'Where a gap comes from'
  ],
  cls   : 'tk-readings',
  name  : 'One Number, Read Two Ways',

  draw(sc) {
    heading(sc, 'Problem statement', 'One number, read two ways')
    tag(sc, BOX.left + 780, 140, 'Schematic')
    const gauge = tideGauge(sc, 1090, 770, 360, 930)
    swotOver(sc, gauge, [1226, 196], [930, SHORE])
    sumBars(sc, gauge, BOX.left, 720, 452)
    gapAtColumn(sc, gauge, 1132)
    turnSlot(sc, BOX.left, 760)
    suspects(sc, [
      ['SWOT', 1226, 126, 'tk-mid'],
      ['The survey', BOX.left + 720, 640, 'tk-end'],
      ['The gauge', 1180, 286, '']
    ])
  }
}
