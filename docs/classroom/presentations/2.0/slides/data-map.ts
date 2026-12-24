/**
 * The map slide 6 falls onto: the site's coast with each pass's swaths laid
 * down in the order SWOT flies them, the ground no pass covers darkened, and
 * each live gauge sized by its passes a cycle, the Kennebec's in solid ink.
 */
import type { Box } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import * as site from '../../stage/site.ts'
import { gaugesOf, spotsOf } from './data-dots.ts'
import { MAINE } from './data-globe.ts'
import * as dataPasses from './data-passes.ts'
import { TILT, tiltAt, tilter } from './data-tilt.ts'
import { carriedWest, veilAhead, veilOf } from './data-veil-still.ts'
import { fx, put, show, styled } from './motion.ts'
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
 * A rect over `box` in the page's ground, whole at the first point of `ramp` and
 * before it, and clear at its second and past it.
 */
function grounded(
  sc: Scene,
  box: Box,
  defs: Element,
  id: string,
  parent: Element,
  [x1, y1, x2, y2]: Box
): SVGRectElement {
  const [x, y, width, height] = box
  const ends = { x1: fx(x1), x2: fx(x2), y1: fx(y1), y2: fx(y2) }
  const ramp = sc.el('linearGradient', { ...ends, gradientUnits: 'userSpaceOnUse', id }, defs)
  sc.el('stop', { class: 'tk-dt-page', offset: 0 }, ramp)
  sc.el('stop', { class: 'tk-dt-page', offset: 1, 'stop-opacity': 0 }, ramp)
  return sc.el('rect', { fill: `url(#${id})`, height: fx(height), width: fx(width), x: fx(x), y: fx(y) }, parent)
}

/**
 * The page's ground over everything outside `PANEL`, fading out across the
 * first `FADE` units in from its left and top edges, so what is drawn under it
 * fades in from the column and the title.
 */
function edgesOf(sc: Scene): SVGGElement {
  const [x, y, width, height] = PANEL
  const group = sc.g()
  const [west, north, east, south] = [-1600, -900, 3200, 1800]
  const left: Box = [west, north, x + FADE.left - west, south - north]
  grounded(sc, left, sc.defs, sc.id('left'), group, [x, 0, x + FADE.left, 0])
  const top: Box = [west, north, east - west, y + FADE.top - north]
  grounded(sc, top, sc.defs, sc.id('top'), group, [0, y, 0, y + FADE.top])
  const past = `M${x + width} ${north}H${east}V${south}H${west}V${y + height}H${x + width}Z`
  sc.el('path', { class: 'tk-dt-past', d: past }, group)
  return group
}

/**
 * Fades the coast out to the north and ends the land at `ASHORE`, under the
 * page's ground, and carries it west of where its data ends, which the tipped
 * map would otherwise show.
 */
function fade(sc: Scene, ch: site.Plated, land: Element): void {
  const [x, y, width, height] = [DRAWN[0] - BOX[0], DRAWN[1] - BOX[1], DRAWN[2], DRAWN[3]]
  ch.inner.removeAttribute('clip-path')
  const north = grounded(sc, [x, y, width, 80 - y], ch.defs, sc.id('north'), ch.world, [0, -10, 0, 80])
  const ashore = sc.el('rect', { class: 'tk-dt-past', height, width, x: fx(x), y: fx(ASHORE - BOX[1]) }, ch.world)
  land.after(north, ashore)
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
 * landing from `from` to `to`. It pauses after the coast and after the gauges.
 */
export function* map(sc: Scene, from: number, to: number) {
  const ch = site.recorded.plate(sc, BOX, 0, undefined, { land: 'tk-dt-shore', bare: true, shown: DRAWN })
  const land = ch.world.querySelector<SVGPathElement>('.tk-dt-shore')!
  fade(sc, ch, land)
  yield
  const shade = dataPasses.shadeOf(sc, ch, [TIPPED[0] - BOX[0], TIPPED[1] - BOX[1], TIPPED[2], TIPPED[3]])
  const passes = dataPasses.passesOf(sc, ch, from, to)
  const gauges = gaugesOf(sc, ch, passes.starts)
  yield
  const veil = veilOf(sc, ch, land, gauges.marks, { ashore: ASHORE - BOX[1], box: BOX, panel: TIPPED })
  const craft = passes.craft([BOX[0], BOX[1]])
  const tilt = tilter(sc, ch.P(MAINE), ch.group)
  return {
    capsule: gauges.capsule,
    ch,
    edges: edgesOf(sc),
    marks: gauges.marks,
    paint(now: number): void {
      veil()
      tilt(now > from - 1.5 ? tiltAt(now, to) : 0)
      passes.paint(now)
      gauges.paint(now)
      const washed = run(now, to + TILT.hold + 0.1, 0.9)
      styled(shade, 'display', washed > 0 ? '' : 'none')
      show(shade, washed)
      craft(now)
    },
    /** Sets the map at `opacity`, its land hidden while the globe is `falling` onto it. */
    under(opacity: number, falling: boolean): void {
      put(ch.group, 'opacity', opacity.toFixed(3))
      // The veil is a separate image, so it stays over the sea while the land is hidden.
      styled(land, 'visibility', falling ? 'hidden' : '')
    }
  }
}
