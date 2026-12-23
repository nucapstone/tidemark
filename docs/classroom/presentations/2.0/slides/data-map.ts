/**
 * The map slide 6 falls onto: the site's coast with each pass's swaths laid
 * down in the order SWOT flies them, the ground no pass covers darkened, and
 * each live gauge sized by its passes a cycle, the Kennebec's in solid ink.
 */
import { type Box, polygon } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import * as site from '../../stage/site.ts'
import { gaugesOf, spotsOf } from './data-dots.ts'
import { MAINE } from './data-globe.ts'
import * as dataPasses from './data-passes.ts'
import { TILT, tiltAt, tilter } from './data-tilt.ts'
import { carriedWest, veilAhead, veilOf } from './data-veil-still.ts'
import { fx, show } from './motion.ts'
import { run } from './timeline.ts'

/**
 * The box the gauges are fitted to on the stage, the panel the map shows right
 * of the column and below the title, the panel widened and carried up to the
 * stage's top for the veil and shade, whose edges would otherwise tip into view
 * inside it, the wider box the plate draws so the tipped map still fills the
 * panel, and the stage height the land and its veil end at.
 */
const BOX: Box = [551.6, 192.4, 921.2, 612.4]
export const PANEL: Box = [500, 160, 1100, 740]
const TIPPED: Box = [300, 0, 1500, 900]
const DRAWN: Box = [300, -300, 1500, 1300]
const ASHORE = 816.8
/**
 * How far the map fades in from the panel's left edge and from its top.
 */
const FADE = { left: 60, top: 45 } as const

/**
 * The wash over the ground no pass's swaths reach: a rect on the plate masked
 * to everything outside the passes' outlines.
 */
function shadeOf(sc: Scene, ch: site.Plated): SVGRectElement {
  const id = sc.id('nopass')
  const holes = dataPasses.NUMBERS.flatMap(number =>
    dataPasses.halvesOn(ch, number).map(corners => `<path d="${polygon(corners)}" fill="#000"/>`)
  ).join('')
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
 * What the veil's picture is drawn from, laid out as `map` lays its plate.
 */
function veiled() {
  const fit = site.recorded.fitOf(BOX, undefined, 0)
  const marks = spotsOf(gauge => {
    const [x, y] = fit.at(gauge)
    return [BOX[0] + x, BOX[1] + y]
  })
  return { box: BOX, marks, panel: TIPPED, shore: carriedWest(fit.shore, TIPPED[0] - BOX[0]) }
}

/**
 * Draws the veil's picture before the slide is built.
 */
export const readyVeil = (): Promise<void> => veilAhead(veiled)

/**
 * The map's passes and gauges, and its painter at `now`, with the passes
 * landing from `from` to `to`.
 */
export function map(sc: Scene, from: number, to: number) {
  const ch = site.recorded.plate(sc, BOX, 0, undefined, { land: 'tk-dt-shore', bare: true, shown: DRAWN })
  const land = ch.world.querySelector('.tk-dt-shore')!
  fade(sc, ch, land)
  const shade = shadeOf(sc, ch)
  const passes = dataPasses.passesOf(sc, ch, from, to)
  const gauges = gaugesOf(sc, ch, passes.starts)
  const veil = veilOf(sc, ch, land, gauges.marks, { box: BOX, panel: TIPPED })
  const craft = passes.craft([BOX[0], BOX[1]])
  const fadeMask = ch.group.getAttribute('mask')!
  const tilt = tilter(sc, ch.P(MAINE), FADE, ch.group, PANEL)
  return {
    capsule: gauges.capsule,
    ch,
    fadeMask,
    group: ch.group,
    land: land as SVGPathElement,
    marks: gauges.marks,
    paint(now: number): void {
      veil()
      tilt(now > from - 1.5 ? tiltAt(now, to) : 0)
      passes.paint(now)
      gauges.paint(now)
      show(shade, run(now, to + TILT.hold + 0.1, 0.9))
      craft(now)
    }
  }
}
