/**
 * Slide 2's record: the sea the camera rides, the two traces drawn at its head,
 * the buoys on its swell, the January 2024 storm's marks, and the question the
 * Machias head floats on.
 */
import { clamp, smoothstep } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { ramp } from '../../stage/svg.ts'
import { fx } from './motion.ts'
import { inOut } from './opening-motion.ts'
import * as m from './readers-motion.ts'
import { type Block, block } from './readers-rail.ts'

/**
 * The sea's foot, the top of its grid, and where the traces' heads stand.
 */
const FOOT = 900
const GRID = 456
const HEAD = 1000
/**
 * The storm: its peak along the record, the swell's period, base, and height,
 * the surge, and how far Machias parts from the federal gauge.
 */
const PEAK = 2500
const PERIOD = 520
const BASE = 596
const SWELL = 28
const SURGE = 70
const LIFT = 60

const federal = (x: number): number =>
  BASE - SWELL * Math.cos(((x - PEAK) / PERIOD) * 2 * Math.PI) - SURGE * Math.exp(-(((x - PEAK) / 460) ** 2))
const machias = (x: number): number => federal(x) - LIFT * Math.exp(-(((x - PEAK) / 250) ** 2))
const swell = (x: number, sec: number): number =>
  federal(x) - 22 + 5 * Math.sin(x / 37 + sec * 2.4) + 7 * Math.sin(x / 61 - sec * 1.5)

function seat(part: Element, x: number, y: number, ax = 'cx', ay = 'cy'): void {
  part.setAttribute(ax, fx(x))
  part.setAttribute(ay, fx(y))
}

/**
 * The traces' two heads and the rings about Machias's. Returns the step placing
 * them at `x`, the federal head at `fy` and Machias's at `ly`.
 */
function heads(sc: Scene, parent: Element): (t: number, sec: number, x: number, fy: number, ly: number) => void {
  const halos = ['federal', 'lab'].map(net => sc.el('circle', { class: `tk-halo-${net}`, r: 17 }, parent))
  const fed = sc.el('circle', { class: 'tk-head-federal', r: 8 }, parent)
  const lab = sc.el('circle', { class: 'tk-head-lab', r: 8 }, parent)
  const glow = sc.el('circle', { class: 'tk-glow', r: 20 }, parent)
  const survey = sc.el('circle', { class: 'tk-survey', r: 30 }, parent)
  return (t, sec, x, fy, ly) => {
    ;[fed, lab].forEach((part, i) => {
      const beat = m.through([1, 1.8, 1], (t - m.CUE.federal - i * 0.14) / 0.9)
      seat(part, x, i ? ly : fy)
      part.setAttribute('r', fx(8 * beat))
      seat(halos[i]!, x, i ? ly : fy)
    })
    const turn = (sec * 0.8) % 1
    seat(glow, x, ly)
    glow.setAttribute('r', fx(16 + 10 * turn))
    glow.style.strokeOpacity = (1 - turn).toFixed(3)
    m.fade(glow, m.run(t, m.CUE.machias - 0.3, 0.3))
    seat(survey, x, ly)
    survey.style.strokeDashoffset = fx(-sec * 18)
    m.fade(survey, m.run(t, m.CUE.every + 0.3, 0.5))
  }
}

/**
 * How far the camera has ridden at `t`: eased from rest to the storm as Machias
 * is named, then creeping on to the end.
 */
export function camera(t: number): number {
  const named = m.CUE.machias
  return t <= named ? 1500 * smoothstep(t / named) : 1500 + 230 * smoothstep((t - named) / (m.TAKE.ride - named))
}

/**
 * The sea and its grid. Returns the step painting them.
 */
export function water(sc: Scene): (at: number, sec: number) => void {
  const id = sc.id('band')
  sc.el('rect', { height: FOOT + 20, width: 1640, x: -20, y: -20 }, sc.el('clipPath', { id }, sc.defs))
  const band = sc.g({ 'clip-path': `url(#${id})` })
  const world = sc.g({}, band)
  const sea = ramp(
    'linearGradient',
    { id: sc.id('sea'), x1: 0, x2: 0, y1: 440, y2: FOOT },
    [
      [0, 1, 'tk-sea-top'],
      [1, 1, 'tk-sea-foot']
    ],
    sc.defs
  )
  let grid = ''
  for (let x = 0; x <= 4400; x += PERIOD / 2) grid += `M${x} ${GRID}V${FOOT}`
  sc.el('path', { class: 'tk-grid', d: grid }, world)
  const far = sc.el('path', { class: 'tk-sea-far' }, band)
  const near = sc.el('path', { fill: `url(#${sea.id})` }, band)
  return (at, sec) => {
    world.setAttribute('transform', `translate(${fx(-at)} 0)`)
    let front = `M-20 ${FOOT}`
    let back = front
    for (let x = at - 20; x <= at + 1640; x += 8) {
      front += `L${fx(x - at)} ${fx(federal(x) + 5 * Math.sin(x / 37 + sec * 2.4) + 12)}`
      back += `L${fx(x - at)} ${fx(swell(x, sec))}`
    }
    near.setAttribute('d', `${front}L1620 ${FOOT}Z`)
    far.setAttribute('d', `${back}L1620 ${FOOT}Z`)
  }
}

/**
 * The sixteen forecast points as can buoys on the swell, thinning east from
 * under the rule of the block at `x`.
 */
export function buoys(sc: Scene, parent: Element, x: number): (t: number, sec: number) => void {
  const all = sc.g({}, parent)
  const fleet = Array.from({ length: 16 }, (_, i) => {
    const at = x - 22 + 1040 * (0.6 * (i / 15) ** 2 + 0.4 * (i / 15))
    const place = sc.g({}, all)
    const buoy = sc.g({}, place)
    sc.el('ellipse', { class: 'tk-buoy-shade', cx: 0, cy: 1, rx: 12, ry: 2.6 }, buoy)
    sc.el('path', { class: 'tk-buoy-mast', d: 'M0 -18V-29' }, buoy)
    sc.el('path', { class: 'tk-buoy-body', d: 'M-8.5 1L-6 -15Q0 -19.5 6 -15L8.5 1Q0 3.5 -8.5 1Z' }, buoy)
    sc.el('path', { class: 'tk-buoy-band', d: 'M-7.2 -8.5H7.2L6.8 -5H-6.8Z' }, buoy)
    const light = sc.el('circle', { class: 'tk-buoy-lamp', cx: 0, cy: -31.5, r: 7 }, buoy)
    sc.el('circle', { class: 'tk-buoy-lamp', cx: 0, cy: -31.5, r: 3.2 }, buoy)
    return { at, buoy, light, place }
  })
  const cue = m.CUE.thinning - 0.2
  return (t, sec) => {
    const gone = m.run(t, m.CUE.january + 0.12, 0.7, inOut)
    m.shift(all, (1 - 0.6 * m.run(t, m.CUE.noaa, 0.6)) * (1 - gone), -24 * gone)
    fleet.forEach(({ at, buoy, light, place }, i) => {
      place.setAttribute('transform', `translate(${fx(at)} ${fx(swell(at, sec))})`)
      const p = m.spring(t, cue + i * 0.07, 0.35, 0.7)
      m.shift(buoy, p, -36 * (1 - p))
      light.style.opacity = (0.12 + 0.3 * Math.max(0, Math.sin(sec * 2.2 - i * 0.7)) ** 4).toFixed(3)
    })
  }
}

/**
 * The two traces, their heads and names, and the unknown height the Machias
 * head floats on at the last beat.
 */
export function traces(sc: Scene, parent: Element): (t: number, sec: number, at: number) => void {
  const group = sc.g({}, parent)
  const fedLine = sc.el('path', { class: 'tk-trace tk-trace-federal' }, group)
  const labLine = sc.el('path', { class: 'tk-trace tk-trace-lab' }, group)
  const ride = heads(sc, group)
  const labName = sc.text(0, 0, 'Machias', 'tk-lede tk-halo tk-name tk-is-apricot', {}, group)
  const fedName = sc.text(0, 0, 'Federal', 'tk-lede tk-halo tk-name tk-is-celadon', {}, group)
  const ask = sc.text(0, 0, 'Sensor height?', 'tk-lede tk-halo tk-ask', {}, group)
  const pointer = sc.g({}, group)
  const arrow = m.vee(sc, pointer, [0, 0, -36, 0, -50, 40], 22, 'dot')
  return (t, sec, at) => {
    const head = at + HEAD
    const since = t - m.CUE.every
    // The float swings by the take's seconds, unlike the sea under it.
    const float = since > 0 ? 14 * Math.sin(since * 2) * clamp(since / 0.9) : 0
    let fedPath = ''
    let labPath = ''
    for (let x = at - 20; x < head; x += 8) {
      const bend = clamp(1 - (head - x) / 140)
      fedPath += `${fedPath ? 'L' : 'M'}${fx(x)} ${fx(federal(x))}`
      labPath += `${labPath ? 'L' : 'M'}${fx(x)} ${fx(machias(x) + float * bend)}`
    }
    const fy = federal(head)
    const ly = machias(head) + float
    fedLine.setAttribute('d', `${fedPath}L${fx(head)} ${fx(fy)}`)
    labLine.setAttribute('d', `${labPath}L${fx(head)} ${fx(ly)}`)
    ride(t, sec, head, fy, ly)
    seat(labName, head + 24, ly - 16, 'x', 'y')
    seat(fedName, head + 24, fy + 30, 'x', 'y')
    const gone = m.run(t, m.CUE.every, 0.4)
    ;[labName, fedName].forEach((name, i) => m.fade(name, m.run(t, 0.69 + i * 0.14, 0.6) * (1 - gone)))
    seat(ask, head + 84, ly - 58, 'x', 'y')
    m.fade(ask, m.run(t, m.CUE.every + 0.5, 0.5))
    pointer.setAttribute('transform', `translate(${fx(head + 76)} ${fx(ly - 66)})`)
    m.fade(pointer, m.run(t, m.CUE.every + 0.56, 0.3))
    m.stroke(arrow.shaft, m.run(t, m.CUE.every + 0.56, 0.6))
    m.pop(arrow.head, t, m.CUE.every + 1.05)
  }
}

/**
 * The storm: the dike crest between the peaks, Machias's water over it, and the
 * gap dimensioned and counted up in its block.
 */
export function storm(sc: Scene, parent: Element): { part: Block; paint: (t: number) => void } {
  const [top, low] = [machias(PEAK), federal(PEAK)]
  const crest = Math.round((top + low) / 2) + 4
  const dikes = sc.g({}, parent)
  let over = ''
  let first = PEAK
  let last = PEAK
  for (let x = PEAK - 160; x <= PEAK + 160; x += 4) {
    if (machias(x) >= crest) continue
    if (!over) first = x
    over += `${over ? 'L' : 'M'}${x} ${fx(machias(x))}`
    last = x
  }
  const spill = sc.el('path', { class: 'tk-spill', d: `${over}L${last} ${crest}L${first} ${crest}Z` }, dikes)
  const line = sc.el('path', { class: 'tk-crest', d: `M${PEAK - 280} ${crest}H${PEAK + 50}` }, dikes)
  sc.text(PEAK - 280, crest - 14, 'Dike crest', 'tk-label-ink', {}, dikes)
  const gap = m.vee(sc, parent, [PEAK, low - 9, PEAK, (top + low) / 2, PEAK, top + 9], 17, 'bar')
  const part = block(sc, parent, PEAK + 44, 'apricot', [
    '+30 cm',
    'Machias, January 2024',
    'over the federal gauge 20 km east'
  ])
  return {
    part,
    paint(t) {
      const { crew, dike, every, thirty } = m.CUE
      const back = 1 - 0.6 * m.run(t, every, 0.6)
      m.fade(dikes, m.run(t, dike - 0.4, 0.3) * back)
      // The crest is dashed, so it is uncovered from the left rather than drawn by its dashes.
      line.setAttribute('d', `M${PEAK - 280} ${crest}h${fx(330 * m.run(t, dike - 0.4, 0.7))}`)
      spill.style.opacity = m.through([0, 1, 0.55, 1], (t - dike) / 1.4).toFixed(3)
      m.fade(gap.group, m.run(t, thirty - 0.15, 0.2) * back)
      m.stroke(gap.shaft, m.run(t, thirty - 0.15, 0.45))
      m.pop(gap.head, t, thirty + 0.22)
      const gone = m.run(t, crew - 0.9, 0.7, inOut)
      m.stroke(part.rule, m.run(t, thirty - 0.3, 0.6))
      m.rise(part.words, t, thirty - 0.1, 16)
      if (gone > 0) {
        m.shift(part.words, 1 - gone, -24 * gone)
        m.shift(part.rule, 1 - gone, -24 * gone)
      } else part.rule.style.cssText = ''
      part.figure.textContent = `+${Math.round(30 * m.run(t, thirty - 0.115, 0.8, u => m.out(u, 3)))} cm`
    }
  }
}
