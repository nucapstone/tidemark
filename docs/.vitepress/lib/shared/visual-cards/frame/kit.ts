import * as svg                 from '@tidemark/kit/drawing'
import { markAt }               from '../../gauges/map/coast.ts'
import type * as gauges         from '../../gauges/map/stations.ts'
import { PALETTE }              from '../../identity/palette.ts'
import { mix }                  from '../../preview/elements.ts'
import type { Kit }             from '../../preview/kit.ts'
import { NIGHT, PEN, type Pen } from './ink.ts'
import { Lettering }            from './lettering.ts'
import { Paints, type Slots }   from './paints.ts'

/**
 * What a card's drawing is drawn into: the scope its ids are made unique by,
 * the paper the site's marks stand on, the words it sets, the paint its marks
 * take, and the colors of its own parts.
 */
export interface Context {
  ground  : string
  id      : (name: string) => string
  letters : Lettering
  paints  : Paints
  pen     : Pen
}

/**
 * The paper the site's marks stand on in a card's drawing, a step above the
 * sea, which fills the land and seats each pin.
 */
const PAPER = mix(PALETTE['toronto-deep'], NIGHT, 0.62)

/**
 * What a card's drawing is drawn into, its words set in the faces `kit`
 * reads, its ids made unique under the card, and its marks painted on the
 * card's paper with the pen every card takes.
 */
export const contextOf = (kit: Kit): Context => ({
  ground  : PAPER,
  id      : name => `card-${name}`,
  letters : new Lettering(kit.faces),
  paints  : new Paints(PAPER),
  pen     : PEN
})

/**
 * One visual's drawing on its card, laid out to the box the card leaves it.
 */
export type Drawing = (box: svg.Box, context: Context) => string

/**
 * The largest box of `aspect` inside `box`, centered in it, or set against its
 * far side where `end`.
 */
export function fit([x, y, w, h]: svg.Box, aspect: number, end = false): svg.Box {
  const width  = Math.min(w, h * aspect)
  const height = width / aspect
  return [x + (end ? w - width : (w - width) / 2), y + (h - height) / 2, width, height]
}

/**
 * The halo the network draws round a gauge that sits in the gap of every pass.
 */
export const haloed = (at: svg.Point, radius: number, stroke: string): string =>
  svg.circle(at, radius, { 'fill': 'none', stroke, 'stroke-dasharray': '2.5 2.5', 'stroke-width': 1.5 })

/**
 * Marks of the site's own set at sizes of a card's choosing, painted as the
 * site paints them, with `slots` naming any slot they take apart from the
 * card's own.
 */
export const inked = (context: Context, children: readonly string[], slots: Slots = {}): string =>
  svg.el('g', { class: `tr ${context.paints.group({ ground: context.ground, ...slots })}` }, children)

/**
 * Each gauge's mark as the gauge map draws it, centered on its point at its
 * scale, painted by the site's own rules.
 */
export const marked = (context: Context, placed: readonly (readonly [gauges.Mark, svg.Point, number])[]): string =>
  inked(context, placed.map(([kind, at, scale]) =>
    svg.el('g', { transform: `translate(${svg.xy(at)}) scale(${svg.fixed(scale, 3)})` }, [markAt(kind, [0, 0])])))

/**
 * The network's ring for a pass covering a gauge, `count` of them around
 * `at`, the innermost `radius` across and each further one `step` out.
 */
export const ringed = (at: svg.Point, count: number, radius: number, step: number, stroke: string, width = 1.6): string =>
  svg.range(0, count - 1, 1).map(k => svg.circle(at, radius + k * step, { fill: 'none', stroke, 'stroke-width': width })).join('')

/**
 * A drawing the site ships as a whole document, such as a table's row or a
 * join's mark, set into `box`, its ids made the card's own and its marks
 * painted with the card's slots.
 */
export function rooted(markup: string, [x, y, w, h]: svg.Box, context: Context, name: string): string {
  const laid = `x="${svg.fixed(x, 2)}" y="${svg.fixed(y, 2)}" width="${svg.fixed(w, 2)}" height="${svg.fixed(h, 2)}"`
  return inked(context, [svg.scoped(markup, context.id(name)).replace('<svg ', `<svg ${laid} preserveAspectRatio="xMidYMid meet" `)])
}

/**
 * A horizontal hairline.
 */
export const rule = (y: number, from: number, to: number, stroke: string, attributes: svg.Attributes = {}): string =>
  svg.el('path', { d: svg.level(y, from, to), stroke, ...attributes })

/**
 * A place's name short enough to set beside its mark: the name it opens on,
 * or where that runs long, the town after it, or the town the name itself
 * ends on.
 */
export function short({ locality, title }: { locality: string | null, title: string }): string {
  if (title.length <= 20) return title
  if (locality) return locality
  return title.split(/ (?:at|near) /u).at(-1)!
}

/**
 * A tile in the night's raised tone, the one surface every drawing sets.
 */
export const tile = ([x, y, w, h]: svg.Box, fill: string, stroke = 'none', rx = 10, attributes: svg.Attributes = {}): string =>
  svg.el('rect', { fill, height: svg.fixed(h, 2), rx, stroke, width: svg.fixed(w, 2), x: svg.fixed(x, 2), y: svg.fixed(y, 2), ...attributes })

/**
 * The water's line from `from` to `to`, swelling `rise` either side of
 * `level` once every `wave` pixels.
 */
export const swell = (from: number, to: number, level: number, rise: number, wave: number): svg.Point[] =>
  svg.sampled(from, to, wave / 12, at => level + rise * Math.sin((at - from) / wave * svg.TAU))
