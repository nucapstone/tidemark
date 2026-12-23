/**
 * The map slide 6 falls onto: the site's coast with each pass's swaths laid
 * down in the order SWOT flies them, the ground no pass covers darkened, and
 * each live gauge sized by its passes a cycle, the Kennebec's in solid ink.
 */
import { type Box, clamp, lerp, polygon } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { ACTIVE, type Gauge, IN_GAP } from '../../stage/gauges.ts'
import * as site from '../../stage/site.ts'
import { SAID } from './data-said.ts'
import { TILT, tilter } from './data-tilt.ts'
import { carriedWest, veilOf } from './data-veil.ts'
import { sprung } from './eased.ts'
import { fx, show } from './motion.ts'
import { EASE, run } from './timeline.ts'

/**
 * The box the gauges are fitted to on the stage, the panel the map shows right
 * of the column and below the title, the panel widened and carried up to the
 * stage's top for the veil and shade, whose edges would otherwise tip into view
 * inside it, the wider box the plate draws so the tipped map still fills the
 * panel, and the passes in a cycle and the seconds a pass takes to lay its
 * swaths.
 */
const BOX: Box = [551.6, 191.1, 921.2, 612.9]
const PANEL: Box = [500, 160, 1100, 740]
const TIPPED: Box = [300, 0, 1500, 900]
const DRAWN: Box = [300, -300, 1500, 1300]
const ASHORE = 816.8 // the stage height the land and its veil end at
/**
 * The craft's flight: the seconds it runs behind its swath, the share of its
 * track it eases over at the end, and the swaths' worth of time after which it
 * is hidden where no later pass has taken it.
 */
const CRAFT = { ease: 1 / 3, hold: 2, lag: 0.015 } as const
const CYCLE = { passes: 584, swath: 0.3 } as const
/**
 * The sweep that lights the gauges' dots under each pass: the seconds it takes
 * down the pass's whole track, the seconds it opens after the pass starts, and
 * the bounce and length of the spring each dot grows along.
 */
const DOTS = { bounce: 0.25, length: 0.43, swath: 0.9, wait: 0.04 } as const
/**
 * How far the map fades in from the panel's left edge and from its top.
 */
const FADE = { left: 60, top: 45 } as const

/**
 * One live gauge as the map and the column draw it.
 */
export interface Mark {
  at: number
  gap: boolean
  gauge: Gauge
  node: SVGGElement
  x: number
  y: number
}

/**
 * A gauge's radius for the passes a cycle it holds.
 */
export const radius = (passes: number): number => 5 + 1.6 * passes

/**
 * A gauge's dot: filled in its source's hue, stronger for each pass, or in ink
 * where no pass reaches it.
 */
export function dot(sc: Scene, gauge: Gauge, parent: Element, x = 0, y = 0): { node: SVGGElement; gap: boolean } {
  const gap = IN_GAP.some(other => other.station === gauge.station)
  const node = sc.g({ transform: `translate(${fx(x)} ${fx(y)})` }, parent)
  sc.el(
    'circle',
    {
      class: `tk-dt-dot tk-dt-${gap ? 'gap' : gauge.network}`,
      r: gap ? 7.5 : radius(gauge.numbers.length),
      style: gap ? '' : `fill:color-mix(in srgb, var(--dt-hue) ${44 + 14 * gauge.numbers.length}%, var(--tm-page))`
    },
    node
  )
  return { gap, node }
}

/**
 * A dot grown into place at (`x`, `y`), `seconds` after it lights,
 * overshooting and settling.
 */
export function pop(node: SVGGElement, x: number, y: number, seconds: number): void {
  const p = sprung(seconds, 0, DOTS.bounce, DOTS.length)
  node.setAttribute('transform', `translate(${fx(x)} ${fx(y)}) scale(${Math.max(p, 0.001).toFixed(3)})`)
  node.setAttribute('opacity', fx(p * 3))
}

/**
 * The second each source is named, which sends a ring round its gauges.
 */
const NAMED = { lowcost: SAID.neracoos, noaa: SAID.noaa, usgs: SAID.usgs } as const

/**
 * The dashed capsule round the Kennebec's gauges.
 */
function capsuleOf(sc: Scene, kennebec: readonly Mark[], parent: Element): SVGRectElement {
  const xs = kennebec.map(mark => mark.x)
  const ys = kennebec.map(mark => mark.y)
  const pad = 22
  const width = Math.max(...xs) - Math.min(...xs) + 2 * pad
  return sc.el(
    'rect',
    {
      class: 'tk-dt-capsule',
      height: Math.max(...ys) - Math.min(...ys) + 2 * pad,
      opacity: 0,
      rx: width / 2,
      width,
      x: Math.min(...xs) - pad,
      y: Math.min(...ys) - pad
    },
    parent
  )
}

/**
 * The craft flying the latest pass to have started, placed along that pass's
 * track at `now` with its boom level.
 */
function craftOf(sc: Scene, ch: site.Plated, passes: ReturnType<typeof passesOf>) {
  const craft = site.craft(ch.top, 0.62)
  const tracks = passes.map(pass => site.endsOf(ch, pass.number))
  return (now: number): void => {
    const at = now - CRAFT.lag
    const flying = passes.findLastIndex(pass => pass.start < at)
    const flown = flying < 0 ? CRAFT.hold : (at - passes[flying]!.start) / CYCLE.swath
    craft.setAttribute('opacity', flown < CRAFT.hold ? '1' : '0')
    if (flown >= CRAFT.hold) return
    const [[ax, ay], [cx, cy]] = tracks[flying]!
    const share = craftShare(CRAFT.ease, flown)
    craft.setAttribute(
      'transform',
      `translate(${fx(BOX[0] + ax + (cx - ax) * share)} ${fx(BOX[1] + ay + (cy - ay) * share)})`
    )
  }
}

/**
 * The wash over the ground no pass's swaths reach: a rect on the plate masked
 * to everything outside the passes' outlines.
 */
function shadeOf(sc: Scene, ch: site.Plated, numbers: readonly number[]): SVGRectElement {
  const id = sc.id('nopass')
  const holes = numbers
    .flatMap(number =>
      site.SWATH_OF.get(number)!.map(outline => `<path d="${polygon(outline.map(ch.degrees))}" fill="#000"/>`)
    )
    .join('')
  const [x, y] = [TIPPED[0] - BOX[0], TIPPED[1] - BOX[1]]
  const [, , width, height] = TIPPED
  const area = `x="${fx(x)}" y="${fx(y)}" width="${width}" height="${height}"`
  ch.defs.insertAdjacentHTML(
    'beforeend',
    `<mask id="${id}" maskUnits="userSpaceOnUse" ${area}><rect ${area} fill="#fff"/>${holes}</mask>`
  )
  return sc.el('rect', { class: 'tk-dt-shade', height, mask: `url(#${id})`, opacity: 0, width, x, y }, ch.world)
}

/**
 * A mask over `[x, y, width, height]` filled once by each of `ramps`, a
 * gradient from its first point to its second, black to white unless it fades
 * the black already there away.
 */
function masked(
  ch: site.Plated,
  id: string,
  [x, y, width, height]: Box,
  ramps: readonly (readonly [x1: number, y1: number, x2: number, y2: number, clearing?: boolean])[]
): string {
  const area = `x="${fx(x)}" y="${fx(y)}" width="${width}" height="${height}"`
  const fills = ramps.map(([x1, y1, x2, y2, clearing], at) => {
    const end = clearing ? 'stop-color="#000" stop-opacity="0"' : 'stop-color="#fff"'
    ch.defs.insertAdjacentHTML(
      'beforeend',
      `<linearGradient id="${id}${at}" gradientUnits="userSpaceOnUse" x1="${fx(x1)}" y1="${fx(y1)}" x2="${fx(x2)}" y2="${fx(y2)}"><stop offset="0" stop-color="#000"/><stop offset="1" ${end}/></linearGradient>`
    )
    return `<rect ${area} fill="url(#${id}${at})"/>`
  })
  ch.defs.insertAdjacentHTML(
    'beforeend',
    `<mask id="${id}" maskUnits="userSpaceOnUse" ${area}>${fills.join('')}</mask>`
  )
  return `url(#${id})`
}

/**
 * Fades the map in from the column and the title and the coast out to the
 * north, ends the land at `ASHORE`, and carries it west of where its data ends,
 * which the tipped map would otherwise show.
 */
function fade(sc: Scene, ch: site.Plated, land: Element): void {
  const [x, y] = PANEL
  ch.group.setAttribute(
    'mask',
    masked(ch, sc.id('panel'), PANEL, [
      [x, 0, x + FADE.left, 0],
      [0, y, 0, y + FADE.top, true]
    ])
  )
  const local: Box = [DRAWN[0] - BOX[0], DRAWN[1] - BOX[1], DRAWN[2], DRAWN[3]]
  land.setAttribute('mask', masked(ch, sc.id('north'), local, [[0, -10, 0, 80]]))
  const id = sc.id('ashore')
  ch.defs.insertAdjacentHTML(
    'beforeend',
    `<clipPath id="${id}"><rect x="${fx(local[0])}" y="${fx(local[1])}" width="${local[2]}" height="${fx(ASHORE - DRAWN[1])}"/></clipPath>`
  )
  land.setAttribute('clip-path', `url(#${id})`)
  land.setAttribute('d', carriedWest(ch.fit.shore, TIPPED[0] - BOX[0]))
}

/**
 * Each live gauge's dot on the map, shown as the first of its passes' sweeps
 * reaches it, or as the gap is named where no pass does.
 */
function marksOf(sc: Scene, ch: site.Plated, passes: ReturnType<typeof passesOf>): Mark[] {
  const starts = new Map(passes.map(pass => [pass.number, pass.start]))
  return ACTIVE.map(gauge => {
    const [x, y] = ch.P(gauge)
    const { gap, node } = dot(sc, gauge, ch.top, x, y)
    const landed = Math.min(
      ...gauge.numbers.map(
        number => starts.get(number)! + DOTS.wait + DOTS.swath * clamp(site.along(ch, number, gauge))
      )
    )
    return { at: gap ? SAID.kennebec : landed, gap, gauge, node, x, y }
  })
}

/**
 * Two rings on each gauge: one for its source's name, one for a fresh clone.
 */
const ringsOf = (sc: Scene, marks: readonly Mark[], parent: Element): SVGCircleElement[][] =>
  marks.map(mark => {
    const r = radius(mark.gauge.numbers.length) + 4
    const cls = `tk-dt-ping tk-dt-${mark.gauge.network}`
    return [0, 1].map(() => sc.el('circle', { class: cls, cx: mark.x, cy: mark.y, opacity: 0, r }, parent))
  })

/**
 * One ring at `at` seconds into it: it opens from nothing to `peak` and fades,
 * growing through the three multiples of `r` in `scales`, its stroke with it.
 */
function ripple(
  ring   : SVGElement,
  at     : number,
  r      : number,
  peak   : number,
  scales : readonly [number, number, number],
  length : number
): void {
  const q = clamp(at / length)
  const opening = q < 0.5
  const u = 1 - (1 - (opening ? 2 * q : 2 * q - 1)) ** 1.5
  const scale = opening ? lerp(scales[0], scales[1], u) : lerp(scales[1], scales[2], u)
  ring.setAttribute('r', fx(r * scale))
  ring.setAttribute('opacity', fx(peak * (opening ? u : 1 - u)))
  ring.style.strokeWidth = `${fx(2.5 * scale)}px`
}

function passesOf(sc: Scene, ch: site.Plated, from: number, numbers: readonly number[], to: number) {
  return numbers.map(number => {
    const id = sc.id(`grow${number}`)
    const group = sc.g({ 'clip-path': `url(#${id})`, opacity: '0' }, ch.world)
    for (const outline of site.SWATH_OF.get(number)!)
      sc.el('path', { class: 'tk-dt-swath', d: polygon(outline.map(ch.degrees)) }, group)
    return { group, grow: growth(ch, id, number), number, start: from + ((to - from) * (number - 1)) / CYCLE.passes }
  })
}

/**
 * Clips a pass's swaths to the share of its track already flown, through a rect
 * laid along the track whose far edge follows the craft.
 */
function growth(ch: site.Plated, id: string, number: number): (share: number) => void {
  const [[ax, ay], [bx, by]] = site.endsOf(ch, number)
  const length = Math.hypot(bx - ax, by - ay)
  const reach = 2000
  const turn = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI
  ch.defs.insertAdjacentHTML(
    'beforeend',
    `<clipPath id="${id}"><rect x="${-reach}" y="${-reach}" height="${2 * reach}" width="0" transform="translate(${fx(ax)} ${fx(ay)}) rotate(${fx(turn)})"/></clipPath>`
  )
  const rect = ch.defs.lastElementChild!.firstElementChild!
  return share => rect.setAttribute('width', fx(share < 1 ? reach + share * length : 2 * reach + length))
}

/**
 * The share of its track the craft has covered `flown` swaths' worth of time
 * into a pass: `flown` itself until `ease` of the track is left, then closing on
 * the end without reaching it.
 */
export function craftShare(ease: number, flown: number): number {
  const from = 1 - ease
  return flown < from ? flown : 1 - ease * Math.exp((from - flown) / ease)
}

/**
 * The map's passes and gauges, and its painter at `now`, with the passes
 * landing from `from` to `to`.
 */
export function map(sc: Scene, from: number, to: number) {
  const ch = site.plate(sc, BOX, 0, undefined, { land: 'tk-dt-shore', bare: true, shown: DRAWN })
  const land = ch.world.querySelector('.tk-dt-shore')!
  fade(sc, ch, land)
  const numbers = [...new Set(ACTIVE.flatMap(gauge => gauge.numbers))].toSorted((a, b) => a - b)
  const shade = shadeOf(sc, ch, numbers)
  const passes = passesOf(sc, ch, from, numbers, to)
  const marks = marksOf(sc, ch, passes)
  const capsule = capsuleOf(
    sc,
    marks.filter(mark => mark.gap),
    ch.top
  )
  const rings = ringsOf(sc, marks, ch.top)
  const veil = veilOf(sc, ch, land, marks, { box: BOX, panel: TIPPED })
  const craft = craftOf(sc, ch, passes)
  const fadeMask = ch.group.getAttribute('mask')!
  const tilt = tilter(sc, ch.P({ latitude: 44.4, longitude: -68.9 }), FADE, ch.group, PANEL)
  return {
    capsule,
    ch,
    fadeMask,
    group: ch.group,
    marks,
    paint(now: number): void {
      veil()
      const level = run(now, to + TILT.hold, TILT.level, EASE.inOut)
      tilt(now > from - 1.5 ? TILT.angle * (1 - level) : 0)
      for (const pass of passes) {
        const share = run(now, pass.start, CYCLE.swath, EASE.line)
        pass.group.setAttribute('opacity', share > 0 ? '1' : '0')
        pass.grow(share)
      }
      marks.forEach((mark, index) => {
        pop(mark.node, mark.x, mark.y, now - mark.at)
        const r = radius(mark.gauge.numbers.length) + 4
        ripple(rings[index]![0]!, now - NAMED[mark.gauge.network] - 0.06, r, 0.9, [1, 1.5, 2.6], 1.1)
        ripple(rings[index]![1]!, now - SAID.fresh - 0.04 * (index % 9), r, 0.7, [1, 1.4, 2.2], 1)
      })
      show(shade, run(now, to + TILT.hold + 0.1, 0.9))
      show(capsule, run(now, SAID.gap - 0.2, 0.6))
      craft(now)
    }
  }
}
