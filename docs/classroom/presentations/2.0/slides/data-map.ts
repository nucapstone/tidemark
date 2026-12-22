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
 * The box the gauges are fitted to on the stage, the panel the map shows right
 * of the column and below the title, and the passes in a cycle and the seconds
 * a pass takes to lay its swaths.
 */
const BOX: Box = [551.6, 191.1, 921.2, 612.9]
const PANEL: Box = [500, 160, 1100, 740]
const CYCLE = { passes: 584, swath: 0.9 } as const

/**
 * How far the map tips back in degrees under the passes, its perspective in
 * stage units, and the seconds it takes to level, starting `early` seconds
 * before the last pass has landed.
 */
const TILT = { angle: 50, distance: 1400, early: 0.3, level: 1.6 } as const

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
  const [x, y] = [PANEL[0] - BOX[0], PANEL[1] - BOX[1]]
  const [, , width, height] = PANEL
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
 * Fades the map in from the column and the title, and the coast's north edge
 * out, so no side of the panel shows a cut.
 */
function fade(sc: Scene, ch: site.Plated, land: Element): void {
  const [x, y] = PANEL
  ch.group.setAttribute(
    'mask',
    masked(ch, sc.id('panel'), PANEL, [
      [x, 0, x + 60, 0],
      [0, y, 0, y + 45, true]
    ])
  )
  const local: Box = [x - BOX[0], y - BOX[1], PANEL[2], PANEL[3]]
  land.setAttribute('mask', masked(ch, sc.id('north'), local, [[0, 20, 0, 159]]))
}

/**
 * The veil's lit band along the shore and round each gauge, the softness of
 * their edges, and how strongly the veil lies on the land beyond, in stage
 * units.
 */
const VEIL = { band: 44, gauge: 46, soft: 14, strength: 0.88 } as const

/**
 * The share of the veil left `past` stage units beyond a cut's edge, close to a
 * normal distribution's share under it.
 */
const left = (past: number): number => 0.5 + 0.5 * Math.tanh((1.2 * past) / VEIL.soft)

/**
 * Cuts `path`, grown by `edge`, out of what `ink` holds, its rim softened by
 * strokes each narrower than the last.
 */
function cut(ink: CanvasRenderingContext2D, edge: number, path: Path2D): void {
  const step = 6
  for (let past = 24; past >= -24; past -= step) {
    ink.globalAlpha = 1 - left(past - step / 2) / left(past + step / 2)
    ink.lineWidth = 2 * (edge + past)
    ink.stroke(path)
  }
  ink.globalAlpha = 1
}

/**
 * The paths the veil is cut round: a disc on each gauge, and the Kennebec's as
 * one box, so the shade in its capsule reads whole.
 */
function litOf(marks: readonly Mark[]): readonly Path2D[] {
  const discs = new Path2D()
  for (const mark of marks) {
    const [x, y] = [mark.x - BOX[0], mark.y - BOX[1]]
    discs.moveTo(x + VEIL.gauge - 24, y)
    discs.arc(x, y, VEIL.gauge - 24, 0, 2 * Math.PI)
  }
  const xs = marks.filter(mark => mark.gap).map(mark => mark.x - BOX[0])
  const ys = marks.filter(mark => mark.gap).map(mark => mark.y - BOX[1])
  const gap = new Path2D()
  gap.roundRect(
    Math.min(...xs) - 30,
    Math.min(...ys) - 30,
    Math.max(...xs) - Math.min(...xs) + 60,
    Math.max(...ys) - Math.min(...ys) + 60,
    30
  )
  return [discs, gap]
}

/**
 * The land's own ground laid over the swaths inland, drawn once for each
 * scheme as a still, since a blurred mask over the whole coast would be painted
 * again on every frame a swath lands.
 */
function veilOf(sc: Scene, ch: site.Plated, land: Element, marks: readonly Mark[]): () => void {
  const [x, y, width, height] = PANEL
  const still = sc.el('image', { height, preserveAspectRatio: 'none', width, x: x - BOX[0], y: y - BOX[1] }, ch.world)
  still.setAttribute('mask', land.getAttribute('mask')!)
  let drawn = ''
  return () => {
    const color = getComputedStyle(land).fill
    if (!color || color === drawn) return
    const canvas = document.createElement('canvas')
    canvas.width = 2 * width
    canvas.height = 2 * height
    const ink = canvas.getContext('2d')
    if (!ink) return
    drawn = color
    const shore = new Path2D(ch.fit.shore)
    ink.setTransform(2, 0, 0, 2, 2 * (BOX[0] - x), 2 * (BOX[1] - y))
    ink.fillStyle = color
    ink.globalAlpha = VEIL.strength
    ink.fill(shore, 'evenodd')
    ink.globalCompositeOperation = 'destination-out'
    ink.fillStyle = ink.strokeStyle = '#000'
    ink.lineJoin = 'round'
    cut(ink, VEIL.band, shore)
    for (const path of litOf(marks)) {
      ink.fill(path)
      cut(ink, 24, path)
    }
    still.setAttribute('href', canvas.toDataURL())
  }
}

/**
 * Two rings on each gauge: one for its source's name, one for a fresh clone.
 */
const ringsOf = (sc: Scene, marks: readonly Mark[], parent: Element): SVGCircleElement[][] =>
  marks.map(mark => {
    const r = radius(mark.gauge.numbers.length) + 4
    return [0, 1].map(() => sc.el('circle', { class: 'tk-dt-ping', cx: mark.x, cy: mark.y, opacity: 0, r }, parent))
  })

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
 * Tips the map back about (`x`, `y`) by `angle` degrees. An SVG group takes no
 * 3D transform, so the tipped map moves to a drawing of its own behind the
 * slide's, and moves back once level.
 */
function tilter(sc: Scene, group: SVGGElement, x: number, y: number): (angle: number) => void {
  const host = sc.svg.parentElement!
  const sheet = document.createElement('div')
  const view = sc.svg.cloneNode(false) as SVGSVGElement
  view.removeAttribute('aria-label')
  view.removeAttribute('role')
  view.setAttribute('aria-hidden', 'true')
  Object.assign(view.style, { height: '100%', width: '100%' })
  Object.assign(sheet.style, {
    inset: '0',
    pointerEvents: 'none',
    position: 'absolute',
    transformOrigin: `${fx(x / 16)}% ${fx(y / 9)}%`,
    zIndex: '-1'
  })
  sheet.append(view)
  sc.svg.after(sheet)
  host.setAttribute('style', `${host.getAttribute('style') ?? ''};isolation:isolate`)
  const slot = sc.g()
  group.before(slot)
  return angle => {
    const tipped = angle > 0.01
    if (tipped !== (group.parentNode === view)) {
      if (tipped) view.append(group)
      else slot.after(group)
    }
    sheet.style.transform = tipped
      ? `perspective(${fx((TILT.distance * sheet.clientWidth) / 1600)}px) rotateX(${angle.toFixed(3)}deg)`
      : ''
  }
}

/**
 * The map's passes and gauges, and its painter at `now`, with the passes
 * landing from `from` to `to`.
 */
export function map(sc: Scene, from: number, to: number) {
  const ch = site.plate(sc, BOX, 0, undefined, { land: 'tk-dt-shore', bare: true, shown: PANEL })
  const land = ch.world.querySelector('.tk-dt-shore')!
  fade(sc, ch, land)
  const numbers = [...new Set(ACTIVE.flatMap(gauge => gauge.numbers))].toSorted((a, b) => a - b)
  const shade = shadeOf(sc, ch, numbers)
  const passes = passesOf(sc, ch, from, numbers, to)
  const marks: Mark[] = ACTIVE.map(gauge => {
    const [x, y] = ch.P(gauge)
    const { gap, node } = dot(sc, gauge, ch.top, x, y)
    const landed = Math.min(
      ...passes
        .filter(pass => gauge.numbers.includes(pass.number))
        .map(pass => pass.start + CYCLE.swath * Math.min(1, Math.max(0, site.along(ch, pass.number, gauge))))
    )
    return { at: gap ? SAID.kennebec : landed, gap, gauge, node, x, y }
  })
  const gaps = marks.filter(mark => mark.gap)
  const capsule = capsuleOf(sc, gaps, ch.top)
  const rings = ringsOf(sc, marks, ch.top)
  const veil = veilOf(sc, ch, land, marks)
  const craft = site.craft(ch.top, 0.5)
  const tracks = passes.map(pass => site.endsOf(ch, pass.number))
  const tilt = tilter(sc, ch.group, ...ch.P({ latitude: 44.4, longitude: -68.9 }))
  return {
    capsule,
    ch,
    group: ch.group,
    marks,
    paint(now: number): void {
      veil()
      const level = run(now, to + CYCLE.swath - TILT.early, TILT.level, EASE.inOut)
      tilt(now > from - 1.5 ? TILT.angle * (1 - level) : 0)
      let flying = -1
      passes.forEach((pass, index) => {
        const share = run(now, pass.start, CYCLE.swath, EASE.inOut)
        pass.group.setAttribute('opacity', share > 0 ? '1' : '0')
        pass.grow(share)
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
