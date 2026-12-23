/**
 * Slide 10's tide staff and its sea: the staff standing in the water on its
 * timber pile with its board graduated in centimeters, the sea moving at its
 * foot, SWOT's water line and NOAA's labelled on it, and the gauge's mark
 * riding the staff with the gap between the two.
 */
import type { Scene } from '../../beats/scene.ts'
import { HUE, dimension, label, pivot, place, sine, stroke, tag } from './casebook-icons.ts'
import { SCENE, levels, springOver } from './casebook-data.ts'
import { SAID } from './casebook-said.ts'
import { alpha, fx, keyed } from './motion.ts'
import { EASE, run, steps } from './timeline.ts'

const {
  bed,
  board: [left, right],
  cm,
  gap,
  left: edge,
  post,
  right: end,
  top,
  water
} = SCENE
const SINK = 112
const INK = 'color-mix(in srgb, var(--tm-ink) '
const settle = springOver(0.14)

/**
 * The staff's pile, cap, bolts and graduated board, with the numeral each
 * decimeter carries, which stand apart to ride above the mark.
 */
function board(sc: Scene, staff: SVGGElement): SVGTextElement[] {
  const rect = (x: number, y: number, width: number, height: number, style: string, rx = 0) =>
    sc.el('rect', { height, rx, style, width, x, y }, staff)
  rect(
    post - 22,
    top - 22,
    44,
    bed + 60 - top,
    `fill:${INK}22%, var(--tm-page));stroke:${INK}55%, transparent);stroke-width:1.5`,
    6
  )
  sc.el('path', { d: `M${post - 28} ${top - 18}q28 -18 56 0z`, style: `fill:${INK}45%, var(--tm-page))` }, staff)
  for (const y of [top - 8, bed - 4]) rect(post - 22, y, 44, 4, `fill:${INK}40%, transparent)`)
  rect(left + 5, top + 5, right - left, bed + 40 - top, `fill:${INK}14%, transparent)`, 3)
  rect(left, top, right - left, bed + 40 - top, 'fill:var(--tm-page);stroke:var(--tm-ink);stroke-width:2', 3)
  const numerals: SVGTextElement[] = []
  let marks = ''
  for (let n = 0; n < 13; n++) {
    const y0 = bed - 10 * cm * (n + 1)
    if (y0 < top + 4) break
    marks += `M${left + 6} ${y0}h${2 * cm}v${5 * cm}h${-2 * cm}z${[0, 2, 4].map(i => `M${left + 6} ${y0 + i * cm}h28v${cm}h-28z`).join('')}`
    const y = y0 + Math.round(2.5 * cm + 8)
    numerals.push(label(sc, right - 6, y, String(n + 1), { anchor: 'end', halo: true, ink: true, size: 22 }, staff))
  }
  for (let v = 2; v * cm < bed - top - 4; v += 2)
    if (v % 10) rect(left, bed - v * cm - 0.75, v % 10 === 5 ? 12 : 7, 1.5, 'fill:var(--tm-ink)')
  sc.el('path', { d: marks, style: 'fill:var(--tm-ink)' }, staff)
  for (const y of [top + 6, bed - 50 * cm + 21])
    for (const x of [left + 9, right - 9])
      sc.el('circle', { cx: x, cy: y, r: 3, style: `fill:${INK}55%, transparent)` }, staff)
  return numerals
}

/**
 * The clips and the fade the sea and the staff are held in, as the ids of
 * their definitions.
 */
function clips(sc: Scene) {
  const fade = sc.el(
    'linearGradient',
    { gradientUnits: 'userSpaceOnUse', id: sc.id('fade'), x1: edge, x2: end, y1: 0, y2: 0 },
    sc.defs
  )
  for (const [offset, opacity] of [
    [0, 0],
    [0.09, 1],
    [0.9, 1],
    [1, 0]
  ])
    sc.el('stop', { class: 'tk-white-stop', offset, 'stop-opacity': opacity }, fade)
  const mask = sc.el(
    'mask',
    { height: 560, id: sc.id('edge'), maskUnits: 'userSpaceOnUse', width: end - edge, x: edge, y: 150 },
    sc.defs
  )
  sc.el('rect', { fill: `url(#${fade.id})`, height: 560, width: end - edge, x: edge, y: 150 }, mask)
  const sea = sc.el('clipPath', { id: sc.id('sea') }, sc.defs)
  sc.el('rect', { height: bed - 150, width: end - edge, x: edge, y: 150 }, sea)
  const staff = sc.el('clipPath', { id: sc.id('staff') }, sc.defs)
  sc.el('rect', { height: bed - 150, width: 400, x: 500, y: 150 }, staff)
  return { mask: `url(#${mask.id})`, sea: `url(#${sea.id})`, staff: `url(#${staff.id})` }
}

/**
 * The sea bed, a hairline with a faint shelf of sand along it.
 */
function seaBed(sc: Scene, scene: SVGGElement, ids: ReturnType<typeof clips>): void {
  const shelf = sc.g({ mask: ids.mask }, scene)
  const style = 'fill:color-mix(in srgb, var(--tm-cashmere, var(--tm-quiet)) 40%, transparent)'
  sc.el('rect', { height: 10, style, width: end - edge, x: edge, y: bed - 10 }, shelf)
  stroke(sc, shelf, `M${edge} ${bed}H${end}`, 'stroke:var(--tm-ink);opacity:.5', 2)
}

/**
 * The sea's moving body and the labels that ride with it.
 */
function tide(sc: Scene, scene: SVGGElement, ids: ReturnType<typeof clips>) {
  const outer = sc.g({ 'clip-path': ids.sea }, scene)
  const masked = sc.g({ mask: ids.mask }, outer)
  const body = sc.g({}, masked)
  const swell = sc.g({}, body)
  const surface = (y: number, amplitude: number) => sine(edge - 80, end + 80, y, amplitude, 5, (2 * Math.PI) / 80)
  const wave = surface(water, 4)
  sc.el(
    'path',
    { d: `${wave}V${bed + 260}H${edge - 80}Z`, style: 'fill:color-mix(in srgb, var(--cb-toronto) 30%, transparent)' },
    swell
  )
  for (const [dy, a] of [
    [30, 0.35],
    [62, 0.22],
    [96, 0.14]
  ] as const)
    stroke(sc, swell, surface(water + dy, 2.5), `stroke:var(--cb-toronto);opacity:${a}`, 2)
  sc.el('path', { class: 'tk-cb-pen', d: wave, 'stroke-width': 4 }, swell)
  const labels = sc.g({}, scene)
  const named = tag(sc, labels, end, water - 16, 'SWOT’S WATER LINE', 'swot', { halo: true, hue: HUE.toronto }, 42)
  const noaa = tag(
    sc,
    labels,
    end - 220,
    water + 40,
    'NOAA AT BAR HARBOR',
    'station',
    { halo: true, hue: HUE.celadon },
    16
  )
  pivot(named, noaa)
  return { body, labels, named, noaa, swell }
}

/**
 * The gauge's mark on the staff: a band across the board, a pointer, and a
 * dashed line out to its label.
 */
function mark(sc: Scene, scene: SVGGElement) {
  const move = sc.g({}, scene)
  const group = sc.g({}, move)
  stroke(sc, group, `M${right + 8} ${water}H1180`, 'stroke:var(--tm-apricot-shown);stroke-dasharray:10 8', 3)
  const style = 'fill:var(--tm-apricot-shown)'
  sc.el('rect', { height: 6, rx: 2, style, width: right - left + 12, x: left - 6, y: water - 3 }, group)
  const d = `M${left - 30} ${water - 12}L${left - 10} ${water}L${left - 30} ${water + 12}Z`
  sc.el('path', { d, style }, group)
  const named = tag(sc, group, 1180, water - 16, 'GAUGE’S LEVEL', 'gauge', { halo: true, hue: HUE.apricot }, 12)
  return { group, move, named }
}

/**
 * Part's pulse: a scale that swells and settles over `length` seconds from `at`.
 */
const pulse = (now: number, at: number, peak = 1.1, length = 0.7): number =>
  keyed([1, peak, 1], run(now, at, length, EASE.line))

/**
 * The parts that come and go with the words, as `staffAndSea` makes them.
 */
interface Marked {
  gapG: SVGGElement
  gauge: { group: SVGGElement; named: SVGGElement }
  ghost: SVGGElement
  water0: { named: SVGGElement; noaa: SVGGElement }
}

/**
 * The water line's labels, the mark and its label, the gap, and Jordan's Pier's
 * ghost level at `now`.
 */
function markings(now: number, { gapG, gauge, ghost, water0 }: Marked): void {
  alpha(
    water0.named,
    steps(now, 1, [
      [SAID.lindsey, 0.36, 0],
      [SAID.processing + 0.9, 0.5, 1]
    ])
  )
  place(water0.named, 0, 0, pulse(now, SAID.matches - 0.3))
  alpha(
    water0.noaa,
    steps(now, 0, [
      [SAID.bar - 0.1, 0.4, 1],
      [SAID.jonesport, 0.26, 0]
    ])
  )
  place(water0.noaa, 0, 10 * (1 - run(now, SAID.bar - 0.1, 0.5)), pulse(now, SAID.matches - 0.3))
  alpha(
    gauge.group,
    steps(now, 1, [
      [SAID.lindsey, 0.36, 0],
      [SAID.again + 0.2, 0.4, 1]
    ])
  )
  alpha(
    gauge.named,
    steps(now, 0, [
      [SAID.n80 + 0.25, 0.3, 1],
      [SAID.jonesport, 0.26, 0],
      [SAID.again + 0.7, 0.3, 1]
    ])
  )
  alpha(
    gapG,
    steps(now, 0, [
      [SAID.n80, 0.3, 1],
      [SAID.jonesport, 0.26, 0],
      [SAID.again + 0.3, 0.4, 1]
    ])
  )
  const pop = run(now, SAID.n73, 0.5)
  place(ghost, 0, 0, 0.4 + 0.6 * pop)
  alpha(ghost, Math.min(1, pop * 3) * (1 - run(now, SAID.steady + 0.6, 0.4)))
}

/**
 * A clock giving the seconds `swell` has run at `t` seconds on the page's clock,
 * counted from the last frame a change marked it before the slide landed.
 */
function swellClock(sc: Scene, swell: SVGElement): (t: number) => number {
  let from = 0
  return t => {
    // A change marks the swell on each frame it draws, and the mark is spent here.
    if (swell.dataset.held !== undefined) {
      if (!sc.landed) from = t
      delete swell.dataset.held
    }
    return t - from
  }
}

/**
 * The staff, the sea, the mark, and the gap between the mark and the water
 * line, with a painter of them at `now` and `t` seconds on the page's clock,
 * the sea and the mark standing at `level`.
 */
export function staffAndSea(sc: Scene, scene: SVGGElement) {
  const ids = clips(sc)
  seaBed(sc, scene, ids)
  const outer = sc.g({ 'clip-path': ids.staff }, scene)
  const staff = sc.g({}, outer)
  const numerals = board(sc, staff)
  const water0 = tide(sc, scene, ids)
  const gauge = mark(sc, scene)
  const nums = sc.g({}, sc.g({ 'clip-path': ids.staff }, scene))
  nums.append(...numerals)
  const gapG = sc.g({}, scene)
  const gapLine = stroke(sc, gapG, '', 'stroke:var(--tm-ink)', 2.4)
  const gapHead = sc.el('path', { style: 'fill:var(--tm-ink)' }, gapG)
  const gapName = label(sc, gap + 24, water, 'THE MISS', { halo: true, ink: true }, gapG)
  const ghost = sc.g({}, scene)
  const faded = 'stroke:var(--tm-apricot-shown);opacity:.7'
  stroke(sc, ghost, `M${left - 6} ${water - 73.3 * cm}H${right + 6}`, faded, 3)
  pivot(ghost, gauge.group)
  const sunk = numerals.filter(numeral => +numeral.getAttribute('y')! + SINK > bed)
  const swum = swellClock(sc, water0.swell)
  return {
    paint(now: number, t: number): void {
      const level = levels(now)
      const dive = steps(now, 0, [
        [SAID.sits - 0.2, 0.9, SINK, settle],
        [SAID.processing + 0.2, 0.9, 0, settle]
      ])
      place(staff, 0, dive)
      place(nums, 0, dive)
      const shift = `translate(0 ${fx(level.sea - water)})`
      water0.swell.setAttribute('transform', `translate(${(-(swum(t) * SCENE.swell) % 80).toFixed(2)} 0)`)
      water0.body.setAttribute('transform', shift)
      water0.labels.setAttribute('transform', shift)
      gauge.move.setAttribute('transform', `translate(0 ${fx(level.mark - water)})`)
      const lo = Math.min(level.mark, level.sea)
      const hi = Math.max(level.mark, level.sea)
      const dim = dimension(gap, lo, hi)
      gapLine.setAttribute('d', dim.line)
      gapHead.setAttribute('d', dim.heads)
      gapName.setAttribute('y', fx((lo + hi) / 2 + 9))
      for (const numeral of sunk) alpha(numeral, now >= SAID.sits + 0.7 && now < SAID.processing + 0.42 ? 0 : 1)
      markings(now, { gapG, gauge, ghost, water0 })
    }
  }
}
