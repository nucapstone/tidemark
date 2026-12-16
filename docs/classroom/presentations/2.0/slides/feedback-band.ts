/**
 * The band under slide 5's page, drawn as slide 3 draws its cutaway: water
 * under a crest line, a dash-dot datum, wooden piles, and radar gauges on
 * arms. SWOT passes over two federal stations and reads them against one
 * datum; then the lab's pier stands a kilometer from Portland's station, and
 * the shore rises to the Kennebec's three tide staffs, each crossed out.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene }                          from '../../beats/scene.ts'
import * as site                               from '../../stage/site.ts'
import { BAND, label, lift, line, show }       from './feedback-ink.ts'
import { SAID }                                from './feedback-said.ts'
import { shore }                               from './feedback-shore.ts'
import { fx }                                  from './motion.ts'
import type { Pencil }                         from './pencil.ts'
import { EASE, run }                           from './timeline.ts'

/**
 * The lab's pier: its deck's ends, its deck's top, and the gauge's foot.
 */
const PIER = { from: 196, gauge: { x: 392, y: 700 }, to: 350, top: 652 } as const
/**
 * A dimension's head length and half width, and the tick across each end.
 */
const HEAD = { length: 16, tick: 10, width: 5.5 } as const

/**
 * The sea's surface at `x` and `seconds`, two swells riding the rest line.
 */
const surface = (x: number, seconds: number): number => {
  const phase = seconds * 1000 / 900
  return BAND.level + 4 * Math.sin(x / 170 * 6.283 + phase) + 1.4 * Math.sin(x / 170 * 15.1 - phase * 1.7)
}

/**
 * The crest line from `from` to `to`.
 */
function crest(from: number, to: number, now: number): string {
  let d = ''
  for (let x = from; x <= to; x += 10) d += `${d ? 'L' : 'M'}${x} ${fx(surface(x, now))}`
  return d
}

/**
 * Gradient stops from offset and color pairs.
 */
const stops = (...marks: [number, string][]): string =>
  marks.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('')

/**
 * The masks that fade the band's ends across and its water with depth.
 */
function fades(sc: Scene): { deep: string, ends: string } {
  const id = sc.id('bandfade')
  const { left, right, floor, level } = BAND
  sc.defs.insertAdjacentHTML('beforeend',
    `<linearGradient id="${id}h" gradientUnits="userSpaceOnUse" x1="${left}" x2="${right}" y1="0" y2="0">${stops([0, 'black'], [0.06, 'white'], [0.94, 'white'], [1, 'black'])}</linearGradient>`
    + `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="900"><rect x="${left}" y="520" width="${right - left}" height="${floor - 510}" fill="url(#${id}h)"/></mask>`
    + `<linearGradient id="${id}v" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${level}" y2="${floor}">${stops([0, 'white'], [0.55, 'white'], [1, 'black'])}</linearGradient>`
    + `<mask id="${id}d" maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="900"><rect x="0" y="600" width="1600" height="${floor - 590}" fill="url(#${id}v)"/></mask>`)
  return { deep: `url(#${id}d)`, ends: `url(#${id})` }
}

/**
 * A pile in wood from `y` down into the water.
 */
const pile = (sc: Scene, parent: Element, x: number, y: number, width = 12): SVGRectElement =>
  sc.el('rect', { class: 'tk-fb-wood', height: BAND.floor - y, width, x: x - width / 2, y }, parent)

/**
 * A federal tide station: a capped pile, an arm out over the water, and the
 * radar gauge hung from it in celadon, its dashed beam down to the water, its
 * name beside it, and a ring for "truth".
 */
function station(sc: Scene, deep: string, x: number, name: string, parent: Element) {
  const group = sc.g({ opacity: 0 }, parent)
  pile(sc, sc.g({ mask: deep }, group), x, 640)
  sc.el('rect', { class: 'tk-fb-wood', height: 7, rx: 1.5, width: 18, x: x - 9, y: 634 }, group)
  const gx = x + 34
  const gy = 650
  line(sc, `M${x + 9} 641H${gx}V${gy}`, group, 'tk-fb-arm')
  const unit = sc.g({ transform: `translate(${gx} ${gy}) scale(1.3)` }, group)
  sc.el('rect', { class: 'tk-fb-edge tk-fb-celadon', height: 17, rx: 5, width: 30, x: -15, y: 0 }, unit)
  sc.el('circle', { class: 'tk-fb-eye', cx: 8.5, cy: 8.5, r: 2.4 }, unit)
  sc.el('path', { class: 'tk-fb-edge tk-fb-celadon', d: 'M-6 17H6L11 27Q0 30 -11 27Z' }, unit)
  sc.el('path', { class: 'tk-fb-beam', d: `M${gx - 10} ${fx(650 + 30 * 1.3 + 2)}L${gx - 20} 704M${gx + 10} ${fx(650 + 30 * 1.3 + 2)}L${gx + 20} 704` }, group)
  label(sc, gx + 30, 666, name, 'tk-is-ink', group)
  const ring = sc.el('circle', { class: 'tk-fb-ring', cx: gx, cy: gy + 18, r: 38, opacity: 0 }, group)
  return { gx, group, ring, x }
}

/**
 * A slim filled head at (`x`, `y`) pointing along (`dx`, `dy`).
 */
function head(x: number, y: number, dx: number, dy: number): string {
  const { length, width } = HEAD
  return `M${fx(x)} ${fx(y)}L${fx(x - dx * length - dy * width)} ${fx(y - dy * length + dx * width)}`
    + `Q${fx(x - dx * length * 0.78)} ${fx(y - dy * length * 0.78)} ${fx(x - dx * length + dy * width)} ${fx(y - dy * length - dx * width)}Z`
}

/**
 * A dimension as slide 3 draws one: a shaft stopping short of two slim filled
 * heads, a witness tick across each end. `vertical` and `horizontal` set it.
 */
function dimension(sc: Scene, parent: Element, cls: string) {
  const group = sc.g({ opacity: 0 }, parent)
  const shaft = sc.el('path', { class: `tk-fb-dim ${cls}` }, group)
  const heads = sc.el('path', { class: `tk-fb-head ${cls}` }, group)
  return {
    group,
    horizontal(x0: number, x1: number, y: number): void {
      const { length, tick } = HEAD
      shaft.setAttribute('d', `M${x0} ${y - tick}V${y + tick}M${x1} ${y - tick}V${y + tick}M${fx(x0 + length * 0.7)} ${y}H${fx(x1 - length * 0.7)}`)
      heads.setAttribute('d', head(x0, y, -1, 0) + head(x1, y, 1, 0))
    },
    vertical(x: number, y0: number, y1: number): void {
      const { length, tick } = HEAD
      const sign = Math.sign(y1 - y0) || 1
      shaft.setAttribute('d', `M${x} ${fx(y0 + sign * length * 0.7)}V${fx(y1 - sign * length * 0.7)}M${x - tick} ${fx(y0)}H${x + tick}M${x - tick} ${fx(y1)}H${x + tick}`)
      heads.setAttribute('d', head(x, y0, 0, -sign) + head(x, y1, 0, sign))
    }
  }
}

/**
 * The lab's pier, as slide 3 draws it small, with its radar gauge on the arm.
 */
function lab(sc: Scene, deep: string, parent: Element): SVGGElement {
  const group = sc.g({ opacity: 0 }, parent)
  const { from, gauge, to, top } = PIER
  const under = sc.g({ mask: deep }, group)
  for (const x of [214, 268, 322]) pile(sc, under, x, top + 14, 11)
  const braces = [[219.5, 262.5], [273.5, 316.5]]
    .map(([a, b]) => `M${a} ${top + 20}L${b} ${top + 50}M${b} ${top + 20}L${a} ${top + 50}`).join('')
  line(sc, braces, group, 'tk-fb-brace')
  sc.el('rect', { class: 'tk-fb-wood', height: 14, width: to - from, x: from, y: top }, group)
  line(sc, `M${to} ${top + 7}H${gauge.x + 10}M${gauge.x} ${top + 7}V${gauge.y - 24}`, group, 'tk-fb-arm')
  sc.el('rect', { class: 'tk-fb-edge tk-fb-apricot', height: 17, rx: 5, width: 30, x: gauge.x - 15, y: gauge.y - 28 }, group)
  sc.el('circle', { class: 'tk-fb-eye', cx: gauge.x + 8.5, cy: gauge.y - 19.5, r: 2.4 }, group)
  sc.el('path', { class: 'tk-fb-edge tk-fb-apricot', d: `M${gauge.x - 6} ${gauge.y - 11}H${gauge.x + 6}L${gauge.x + 11} ${gauge.y - 1}Q${gauge.x} ${gauge.y + 2} ${gauge.x - 11} ${gauge.y - 1}Z` }, group)
  label(sc, from, top - 18, 'LAB PIER', 'tk-is-ink', group)
  return group
}

/**
 * SWOT over the water: its craft crossing, the beam to the surface, and its
 * name beside it. Returns the group and the parts that move.
 */
function swot(sc: Scene, parent: Element) {
  const group = sc.g({ opacity: 0 }, parent)
  const beam  = sc.el('path', { class: 'tk-fb-swath', opacity: 0 }, group)
  const craft = sc.g({}, group)
  site.craft(craft, 0.7)
  return { beam, craft, group, name: label(sc, 0, 594, 'SWOT', 'tk-is-toronto', group) }
}

/**
 * Builds the band, and returns its painter, which draws it at `now`.
 */
export function band(sc: Scene, pencil: Pencil): (now: number) => void {
  const { deep, ends } = fades(sc)
  const outer  = sc.g({ opacity: 0 })
  const scene  = sc.g({ mask: ends }, outer)
  const water  = sc.el('path', { class: 'tk-fb-water' }, sc.g({ mask: deep }, scene))
  const sceneA = sc.g({ opacity: 0 }, scene)
  const datum  = line(sc, `M${BAND.left} ${BAND.datum}H${BAND.right}`, sceneA, 'tk-fb-datum')
  const datumT = label(sc, BAND.left + 30, BAND.datum - 14, 'ONE DATUM', 'tk-is-ink tk-halo', sceneA)
  datumT.setAttribute('opacity', '0')
  const agencies = [{ at: SAID.noaa, name: 'NOAA', x: 330 }, { at: SAID.usgs, name: 'USGS', x: 880 }].map(info => {
    const made = station(sc, deep, info.x, info.name, sceneA)
    return Object.assign(made, info, { dim: dimension(sc, sceneA, 'tk-fb-celadon-line') })
  })
  const fly    = swot(sc, sceneA)
  const sceneB = sc.g({ opacity: 0 }, scene)
  const pier   = lab(sc, deep, sceneB)
  const cone   = sc.el('path', { class: 'tk-fb-beam', opacity: 0 }, sceneB)
  const port   = station(sc, deep, 660, 'PORTLAND', sceneB)
  const km     = dimension(sc, sceneB, 'tk-fb-toronto-line')
  const mid    = (PIER.gauge.x + port.gx) / 2
  km.horizontal(PIER.gauge.x, port.gx, 590)
  const kmLabel = label(sc, mid, 572, '1 KM', 'tk-is-toronto tk-mid', sceneB)
  kmLabel.setAttribute('opacity', '0')
  const kenn  = shore(sc, pencil, sceneB)
  const crestLine = line(sc, '', scene)
  return now => {
    const on = run(now, SAID.swot - 0.5, 0.7, EASE.inOut) * (1 - run(now, SAID.nov - 0.8, 0.6, EASE.inOut))
    show(outer, on)
    if (on <= 0) return
    const end   = Math.round(lerp(BAND.right, 934, run(now, SAID.leave - 0.7, 0.5)))
    const crestD = `${crest(BAND.left, end, now)}L${end} ${fx(surface(end, now))}`
    crestLine.setAttribute('d', crestD)
    water.setAttribute('d', `${crestD}L${end} ${BAND.floor}L${BAND.left} ${BAND.floor}Z`)
    paintFirst(now, { agencies, datum, datumT, fly, sceneA })
    paintSecond(now, { cone, km, kmLabel, kenn, mid, pier, port, sceneB })
  }
}

/**
 * The parts of the band's second and last beats.
 */
interface Later {
  cone    : SVGPathElement
  kenn    : ReturnType<typeof shore>
  km      : ReturnType<typeof dimension>
  kmLabel : SVGTextElement
  mid     : number
  pier    : SVGGElement
  port    : ReturnType<typeof station>
  sceneB  : SVGGElement
}

/**
 * The second beat onward at `now`: Portland's station and the lab's pier
 * rising, the kilometer between them, and the Kennebec's staffs crossed out.
 */
function paintSecond(now: number, parts: Later): void {
  const { cone, kenn, km, kmLabel, mid, pier, port, sceneB } = parts
  show(sceneB, run(now, SAID.port - 0.4, 0.5))
  for (const [group, at] of [[port.group, SAID.port], [pier, SAID.pier]] as const) {
    const share = run(now, at - 0.2, 0.8, EASE.spring)
    group.setAttribute('transform', `translate(0 ${fx(24 * (1 - share))})`)
    show(group, share * 2)
  }
  show(cone, run(now, SAID.pier + 0.3, 0.5))
  const { x, y } = PIER.gauge
  cone.setAttribute('d', `M${x - 9} ${y + 2}L${x - 18} ${fx(surface(x - 18, now) - 3)}M${x + 9} ${y + 2}L${x + 18} ${fx(surface(x + 18, now) - 3)}`)
  const spread = Math.max(0.001, run(now, SAID.km - 0.3, 0.7, EASE.inOut))
  km.group.setAttribute('transform', `translate(${mid} 0) scale(${spread.toFixed(3)} 1) translate(${-mid} 0)`)
  show(km.group, spread > 0.002 ? 1 : 0)
  lift(kmLabel, run(now, SAID.km + 0.2, 0.7, EASE.spring), 8)
  show(kenn.group, run(now, SAID.leave - 0.7, 0.5))
  kenn.staffs.forEach((staffed, index) => {
    show(staffed.group, lerp(run(now, SAID.leave - 0.3 + index * 0.22, 0.4), 0.4, run(now, SAID.kenn + 0.9, 0.6)))
    staffed.a.run(now, SAID.kenn + index * 0.33, 0.17)
    staffed.b.run(now, SAID.kenn + index * 0.33 + 0.19, 0.15)
  })
}

/**
 * A federal station with its dimension.
 */
interface Agency {
  at    : number
  dim   : ReturnType<typeof dimension>
  group : SVGGElement
  ring  : SVGElement
  x     : number
}

/**
 * The first beat's drawing at `now`: SWOT passing over the water, the stations
 * rising on their names, and the one datum drawn across and dimensioned from.
 */
function paintFirst(now: number, parts: {
  agencies : readonly Agency[]
  datum    : SVGPathElement
  datumT   : SVGTextElement
  fly      : ReturnType<typeof swot>
  sceneA   : SVGGElement
}): void {
  const { agencies, datum, datumT, fly, sceneA } = parts
  show(sceneA, run(now, SAID.swot - 0.4, 0.5) * (1 - run(now, SAID.port - 0.9, 0.5, EASE.inOut)))
  const x = lerp(500, 720, clamp((now - SAID.swot + 0.6) / (SAID.port - SAID.swot)))
  fly.craft.setAttribute('transform', `translate(${fx(x)} 586)`)
  fly.name.setAttribute('x', fx(x + 56))
  show(fly.group, run(now, SAID.swot - 0.3, 0.6))
  fly.beam.setAttribute('d', `M${fx(x - 6)} 602L${fx(x + 6)} 602L${fx(x + 36)} ${fx(surface(x + 36, now))}L${fx(x - 36)} ${fx(surface(x - 36, now))}Z`)
  show(fly.beam, run(now, SAID.pub - 0.2, 0.5))
  for (const agency of agencies) {
    const share = run(now, agency.at - 0.25, 0.8, EASE.spring)
    agency.group.setAttribute('transform', `translate(0 ${fx(30 * (1 - share))})`)
    show(agency.group, share * 2)
    agency.dim.vertical(agency.x - 40, BAND.datum, surface(agency.x - 40, now))
    show(agency.dim.group, run(now, SAID.datums + 0.15, 0.5))
    const ring = clamp((now - SAID.truth) / 0.9)
    agency.ring.setAttribute('r', fx(34 + 22 * EASE.out(ring)))
    agency.ring.setAttribute('opacity', fx(ring > 0 && ring < 1 ? 0.9 * (1 - ring) : 0))
  }
  const drawn = run(now, SAID.datums - 0.25, 0.7, EASE.inOut)
  datum.setAttribute('d', `M${BAND.left} ${BAND.datum}H${fx(lerp(BAND.left, BAND.right, drawn))}`)
  show(datum, drawn > 0.002 ? 1 : 0)
  lift(datumT, run(now, SAID.datums + 0.25, 0.7, EASE.spring), 8)
}
