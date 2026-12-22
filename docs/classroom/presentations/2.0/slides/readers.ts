/**
 * Slide 2, who reads Maine's tide: the camera pans east along a tide record
 * whose two traces draw at its head, the talk's figures standing in its troughs
 * as the record passes. At the January 2024 storm the lab's Machias trace parts
 * 30 cm above the federal gauge's, and on the last beat it floats on its
 * sensor's unknown height. The traces' shapes are drawn, not dated readings,
 * and the slide says so.
 */
import { clamp, smoothstep } from '@tidemark/kit/drawing'

import type { Scene, Slide } from '../../beats/scene.ts'
import * as schemas from '../../stage/schemas.ts'
import { ramp } from '../../stage/svg.ts'
import { heading } from '../../stage/type.ts'
import { figure } from './parts.ts'

/**
 * Where the camera stands at the end of each beat, and the seconds it takes to
 * get there from the end of the beat before.
 */
const CAMERA = { ends: [1000, 1750, 2000, 2230], seconds: [14, 12, 8, 3] } as const
/**
 * The traces' head on the screen, the storm's peak along the record, and the
 * sea's floor.
 */
const HEAD = 1120
const PEAK = 2900
const FLOOR = 910
/**
 * One storm: the federal gauge's swell and bump, and how far the lab's gauge
 * parts from it at the peak.
 */
const STORM = { base: 590, bump: 112, gap: 60, period: 620, swell: 62, width: 560 } as const

/**
 * The federal gauge's trace at `x` along the record.
 */
const federal = (x: number): number =>
  STORM.base -
  STORM.swell * Math.cos(((x - PEAK) / STORM.period) * 2 * Math.PI) -
  STORM.bump * Math.exp(-(((x - PEAK) / STORM.width) ** 2))

/**
 * The lab's Machias trace at `x`, lifted by `float`.
 */
const machias = (x: number, float = 0): number =>
  federal(x) - STORM.gap * Math.exp(-(((x - PEAK) / (STORM.width * 0.54)) ** 2)) + float

/**
 * The record from `from` to `to` as a path along `height`.
 */
function trace(from: number, to: number, height: (x: number) => number, step = 8): string {
  let d = ''
  for (let x = from; x < to + step; x += step) {
    const u = Math.min(x, to)
    d += `${d ? 'L' : 'M'}${u.toFixed(1)} ${height(u).toFixed(1)}`
  }
  return d
}

/**
 * The sea under the federal trace from `from` to `to`, its surface moving with
 * `seconds`, and `lift` raising a lighter swell behind it.
 */
function sea(from: number, to: number, seconds: number, lift = 0): string {
  const step = 10
  let d = `M${from} ${FLOOR}`
  for (let x = from; x < to + step; x += step) {
    const u = Math.min(x, to)
    const y = federal(u) + 5 * Math.sin(u / 37 + seconds * 2.4) - lift * (1 + 0.3 * Math.sin(u / 61 - seconds * 1.5))
    d += `L${u.toFixed(1)} ${y.toFixed(1)}`
  }
  return `${d}L${to} ${FLOOR}Z`
}

/**
 * The camera's place along the record, a beat's pan running its seconds after
 * the beat begins.
 */
function camera(sc: Scene): number {
  let at = 0
  CAMERA.ends.forEach((end, beat) => {
    const from = beat ? CAMERA.ends[beat - 1]! : 0
    const curve = beat === CAMERA.ends.length - 1 ? smoothstep : clamp
    at += (end - from) * sc.p(beat, CAMERA.seconds[beat], 0, curve)
  })
  return at
}

/**
 * A mask clearing the right of the frame, where the speaker's corner stands,
 * of the sea.
 */
function clearing(sc: Scene): string {
  const id = sc.id('clear')
  const fade = ramp(
    'linearGradient',
    { id: `${id}g`, x1: 1060, x2: 1210, y1: 0, y2: 0 },
    [
      [0, 1, 'tk-mask-in'],
      [1, 1, 'tk-mask-out']
    ],
    sc.defs
  )
  const mask = sc.el(
    'mask',
    { height: schemas.H, id, maskUnits: 'userSpaceOnUse', width: schemas.W, x: 0, y: 0 },
    sc.defs
  )
  sc.el('rect', { fill: `url(#${fade.id})`, height: schemas.H, width: schemas.W }, mask)
  return `url(#${id})`
}

/**
 * The record's sea, two swells of it under a mask, and the page's own
 * gradient on the nearer.
 */
function water(sc: Scene, world: SVGGElement): { near: SVGPathElement; far: SVGPathElement } {
  const gradient = ramp(
    'linearGradient',
    { id: sc.id('sea'), x1: 0, x2: 0, y1: 0, y2: 1 },
    [
      [0, 1, 'tk-sea-top'],
      [1, 1, 'tk-sea-foot']
    ],
    sc.defs
  )
  const far = sc.el('path', { class: 'tk-sea-far' }, world)
  const near = sc.el('path', { fill: `url(#${gradient.id})` }, world)
  return { far, near }
}

/**
 * The slide's four figures, each rising on its beat at the screen column `x`
 * where the camera stands as the beat begins, and gone once the next beat
 * takes the trough.
 */
function figures(sc: Scene, world: SVGGElement): void {
  const rows = [
    {
      beat: 0,
      big: '16',
      cap: 'Forecast points',
      gone: 1,
      hue: 'tk-is-toronto',
      sub: 'in 2022, thinning out to the east',
      x: 700
    },
    {
      beat: 1,
      big: '$75,000',
      cap: 'to over $1,000,000 each',
      gone: 2,
      hue: 'tk-is-ink',
      sub: 'what a NOAA station costs',
      x: 1000 + 640
    },
    {
      beat: 1,
      big: '5',
      cap: 'NOAA stations in Maine',
      gone: 2,
      hue: 'tk-is-celadon',
      sub: 'tracking sea level to the millimeter',
      x: 1000 + 1080
    },
    {
      beat: 2,
      big: '$100s',
      cap: 'Each lab gauge',
      gone: 3,
      hue: 'tk-is-apricot',
      sub: 'hundreds of dollars',
      x: 1750 + 560
    }
  ] as const
  for (const row of rows) {
    const { group } = figure(sc, row.x, 372, row.big, row.cap, row.sub, row.hue, world)
    sc.until(row.gone, sc.at(row.beat, group, 'rise'))
  }
}

/**
 * The peak's marks: the bracket between the traces, the figure beside it, the
 * labels, and the dashed float that marks the Machias sensor's unknown height.
 * Returns the placing of them against the traces.
 */
function peak(sc: Scene, world: SVGGElement): (float: number) => void {
  const bracket = sc.at(2, sc.el('path', { class: 'tk-peak-line' }, world))
  const gain = sc.at(2, sc.text(0, 0, '+30 cm', 'tk-fig-m tk-halo tk-is-ink', {}, world), 'rise')
  const place = sc.at(
    2,
    sc.text(0, 0, 'Machias, January 2024', 'tk-cap tk-halo tk-is-apricot tk-end', {}, world),
    'rise'
  )
  const plate = sc.at(2, sc.g({}, world), 'rise')
  const card = sc.el('rect', { class: 'tk-peak-plate', height: 42, rx: 8, width: 500 }, plate)
  const label = sc.text(0, 0, 'Federal gauge, 20 km away', 'tk-cap tk-is-celadon', {}, plate)
  const float = sc.at(3, sc.el('path', { class: 'tk-peak-line tk-peak-float' }, world))
  return lift => {
    const top = machias(PEAK, lift)
    const low = federal(PEAK)
    bracket.setAttribute('d', `M${PEAK + 22} ${top.toFixed(1)}h12V${low.toFixed(1)}h-12`)
    gain.setAttribute('x', String(PEAK + 50))
    gain.setAttribute('y', (top - 6).toFixed(1))
    place.setAttribute('x', String(PEAK - 30))
    place.setAttribute('y', (top - 30).toFixed(1))
    const px = PEAK + 230
    const py = federal(px) + 58
    label.setAttribute('x', String(px + 16))
    label.setAttribute('y', py.toFixed(1))
    card.setAttribute('x', String(px))
    card.setAttribute('y', (py - 30).toFixed(1))
    float.setAttribute(
      'd',
      `M${PEAK - 58} ${(top - 14).toFixed(1)}V${(top + 34).toFixed(1)}M${PEAK - 68} ${(top - 4).toFixed(1)}l10 -10l10 10M${PEAK - 68} ${(top + 24).toFixed(1)}l10 10l10 -10`
    )
  }
}

function annotations(sc: Scene): void {
  heading(sc, 'WHY IT MATTERS', "Who reads Maine's tide")
  const note = sc.at(0, sc.g(), 'rise')
  sc.text(1520, 222, 'Illustrative shape,', 'tk-note tk-halo tk-end', {}, note)
  sc.text(1520, 252, 'not dated readings', 'tk-note tk-halo tk-end', {}, note)
  sc.at(
    3,
    sc.text(80, 236, 'Every gauge waits on a crew to survey its sensor’s height.', 'tk-lede tk-halo tk-is-ink'),
    'rise'
  )
}

/**
 * Slide 2 in its four beats: the forecast points, the stations' cost, the
 * lab's gauges at the storm, and the survey every gauge waits on.
 */
export const READERS: Slide = {
  beats: ['The forecast', 'The cost', "The lab's gauges", 'The survey'],
  cls: 'tk-readers',
  name: "Who reads Maine's tide",

  draw(sc) {
    const world = sc.g({}, sc.g({ mask: clearing(sc) }))
    const { far, near } = water(sc, world)
    const record = sc.g()
    const fedLine = sc.el('path', { class: 'tk-trace tk-trace-federal' }, record)
    const macLine = sc.el('path', { class: 'tk-trace tk-trace-lab' }, record)
    const heads = [
      sc.el('circle', { class: 'tk-head-federal', r: 8 }, record),
      sc.el('circle', { class: 'tk-head-lab', r: 8 }, record)
    ] as const
    const glow = sc.at(2, sc.el('circle', { class: 'tk-glow', r: 20 }, record))
    figures(sc, record)
    const mark = peak(sc, record)
    annotations(sc)
    sc.tick(s => {
      const at = camera(s)
      const head = at + HEAD
      const sec = s.seconds()
      const move = `translate(${(-at).toFixed(1)} 0)`
      world.setAttribute('transform', move)
      record.setAttribute('transform', move)
      const float = 16 * Math.sin(sec * 1.9) * s.p(3, 0.8, 0, clamp)
      far.setAttribute('d', sea(at - 20, at + 1640, sec, 22))
      near.setAttribute('d', sea(at - 20, at + 1640, sec))
      fedLine.setAttribute('d', trace(at - 20, head, federal))
      macLine.setAttribute(
        'd',
        trace(at - 20, head, x => machias(x, float * Math.exp(-(((x - PEAK) / 300) ** 2))))
      )
      const [fed, lab] = heads
      const swell = 1 + 0.8 * Math.sin(Math.PI * s.p(2, 1.8, 6, clamp))
      fed.setAttribute('cx', head.toFixed(1))
      fed.setAttribute('cy', federal(head).toFixed(1))
      fed.setAttribute('r', (8 * swell).toFixed(1))
      lab.setAttribute('cx', head.toFixed(1))
      lab.setAttribute('cy', machias(head, float).toFixed(1))
      lab.setAttribute('r', (8 * swell).toFixed(1))
      glow.setAttribute('cx', head.toFixed(1))
      glow.setAttribute('cy', machias(head, float).toFixed(1))
      glow.setAttribute('r', (14 + 10 * ((sec * 0.8) % 1)).toFixed(1))
      mark(float)
    })
  }
}
