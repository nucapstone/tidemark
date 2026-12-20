/**
 * The map slide 6 falls onto: the site's coast with each pass's swaths laid
 * down in the order SWOT flies them, the ground no pass covers darkened, and
 * each live gauge sized by its passes a cycle, the Kennebec's in solid ink.
 */
import { type Box, polygon } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { ACTIVE, type Gauge, IN_GAP } from '../../stage/gauges.ts'
import * as site from '../../stage/site.ts'
import { bearing } from '../../stage/svg.ts'
import { SAID } from './data-said.ts'
import { fx, ping, show } from './motion.ts'
import { EASE, run } from './timeline.ts'

/**
 * The map's box on the stage, right of the column, and the passes in a cycle
 * and the seconds a pass takes to lay its swaths.
 */
const BOX: Box = [500, 170, 1100, 730]
const CYCLE = { passes: 584, swath: 0.9 } as const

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
 * A dot grown into place at (`x`, `y`) over progress `p`, overshooting and
 * settling.
 */
export function pop(node: SVGGElement, x: number, y: number, p: number): void {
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
  const [, , width, height] = BOX
  ch.defs.insertAdjacentHTML(
    'beforeend',
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#fff"/>${holes}</mask>`
  )
  return sc.el('rect', { class: 'tk-dt-shade', height, mask: `url(#${id})`, opacity: 0, width }, ch.world)
}

/**
 * Two rings on each gauge: one for its source's name, one for a fresh clone.
 */
const ringsOf = (sc: Scene, marks: readonly Mark[], parent: Element): SVGCircleElement[][] =>
  marks.map(mark => {
    const r = radius(mark.gauge.numbers.length) + 4
    return [0, 1].map(() => sc.el('circle', { class: 'tk-dt-ping', cx: mark.x, cy: mark.y, opacity: 0, r }, parent))
  })

function passesOf(sc: Scene, ch: site.Plated, from: number, to: number) {
  const numbers = [...new Set(ACTIVE.flatMap(gauge => gauge.numbers))].toSorted((a, b) => a - b)
  const passes = numbers.map(number => {
    const group = site.halves(sc, ch, number)
    group.setAttribute('opacity', '0')
    return { group, number, start: from + ((to - from) * (number - 1)) / CYCLE.passes }
  })
  return { numbers, passes }
}

/**
 * The map's passes and gauges, and its painter at `now`, with the passes
 * landing from `from` to `to`.
 */
export function map(sc: Scene, from: number, to: number) {
  const ch = site.plate(sc, BOX, 26)
  const { numbers, passes } = passesOf(sc, ch, from, to)
  const shade = shadeOf(sc, ch, numbers)
  const marks: Mark[] = ACTIVE.map(gauge => {
    const [x, y] = ch.P(gauge)
    const { gap, node } = dot(sc, gauge, ch.top, x, y)
    const landed = Math.min(
      ...passes.filter(pass => gauge.numbers.includes(pass.number)).map(pass => pass.start + CYCLE.swath / 2)
    )
    return { at: gap ? SAID.kennebec : landed, gap, gauge, node, x, y }
  })
  const gaps = marks.filter(mark => mark.gap)
  const capsule = capsuleOf(sc, gaps, ch.top)
  const rings = ringsOf(sc, marks, ch.top)
  const craft = site.craft(ch.top, 0.5)
  const tracks = passes.map(pass => site.endsOf(ch, pass.number))
  return {
    capsule,
    ch,
    group: ch.group,
    marks,
    paint(now: number): void {
      let flying = -1
      passes.forEach((pass, index) => {
        const share = run(now, pass.start, CYCLE.swath, EASE.inOut)
        pass.group.setAttribute('opacity', fx(share))
        if (share > 0 && share < 1) flying = index
      })
      marks.forEach((mark, index) => {
        pop(mark.node, mark.x, mark.y, run(now, mark.at, 0.5, EASE.spring))
        const r = radius(mark.gauge.numbers.length) + 4
        ping(rings[index]![0]!, now - NAMED[mark.gauge.network], r, r * 2.6, 1.1)
        ping(rings[index]![1]!, now - SAID.fresh - 0.04 * (index % 9), r, r * 2.2, 1)
      })
      show(shade, run(now, to + CYCLE.swath - 0.2, 0.9))
      show(capsule, run(now, SAID.gap - 0.2, 0.6))
      craft.setAttribute('opacity', flying < 0 ? '0' : '1')
      if (flying >= 0) {
        const [[ax, ay], [cx, cy]] = tracks[flying]!
        const share = run(now, passes[flying]!.start, CYCLE.swath, EASE.inOut)
        craft.setAttribute(
          'transform',
          `translate(${fx(BOX[0] + ax + (cx - ax) * share)} ${fx(BOX[1] + ay + (cy - ay) * share)}) rotate(${fx(bearing(cx - ax, cy - ay))})`
        )
      }
    }
  }
}
