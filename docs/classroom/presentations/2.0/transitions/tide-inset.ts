/**
 * The coast of slide 9 closes into the casebook's inset, with its count of
 * misses and the four marks that stand under it.
 */
import { cubicOut, lerp, node } from '@tidemark/kit/drawing'
import { least, mean, sum } from 'd3-array'

import * as schemas from '../../stage/schemas.ts'
import { opacityOf, uid } from '../../stage/svg.ts'
import { away, type Reading } from '../../transition/take.ts'
import { LOCATOR, LOCATOR_DROP, PLACES } from '../slides/casebook-data.ts'
import { fx } from '../slides/motion.ts'
import { framed } from '../slides/targets-coast.ts'
import * as frame from './frame.ts'

/** The casebook's apricot, as dark as it shows a miss. */
const SHOWN_APRICOT = 'var(--tm-apricot-shown)'
/** The parts of an element's look a copy in the veil carries with it. */
const LOOK = [
  'display',
  'fill',
  'fill-opacity',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'letter-spacing',
  'opacity',
  'paint-order',
  'stroke',
  'stroke-dasharray',
  'stroke-linejoin',
  'stroke-opacity',
  'stroke-width',
  'text-anchor',
  'visibility'
]
/** The inset's frame where the slide's tile waits, under its own place. */
const waiting = { ...LOCATOR, y: LOCATOR.y + LOCATOR_DROP }

/**
 * A copy of `part` wearing the look its slide's sheet gives it, which the veil
 * sits outside of.
 */
function inked(part: Element): Element {
  const copy = part.cloneNode(true) as Element
  const made = [copy, ...copy.querySelectorAll('*')]
  for (const [i, own] of [part, ...part.querySelectorAll('*')].entries()) {
    const look = getComputedStyle(own)
    for (const property of LOOK) {
      const value = look.getPropertyValue(property)
      ;(made[i] as SVGElement).style.setProperty(property, value)
    }
    if (look.getPropertyValue('fill').startsWith('url(')) (made[i] as SVGElement).style.display = 'none'
  }
  return copy
}

/**
 * A miss as the casebook marks it: a ring on its post under a crossed badge.
 */
function missed(parent: Element): SVGGElement {
  const mark = node('g', {}, parent)
  node('path', { d: 'M0 14v15', stroke: frame.INK, 'stroke-width': 5, 'stroke-linecap': 'round' }, mark)
  node('circle', { r: 13, fill: frame.PAPER, stroke: SHOWN_APRICOT, 'stroke-width': 5 }, mark)
  node('circle', { cx: 18, cy: -23, r: 10, fill: SHOWN_APRICOT }, mark)
  node('path', { d: 'M14-27l8 8m0-8l-8 8', stroke: frame.PAPER, 'stroke-width': 2.5 }, mark)
  return mark
}

/**
 * The zoom that carries slide 9's shore onto the inset's, fitted on where each
 * draws the casebook's gauges, as a transform for each share of the way.
 */
function zoomed(there: (readonly [number, number])[]): (f: number) => string {
  const { at } = framed()
  const here = PLACES.map(at)
  const middle = (points: typeof there | typeof here): [number, number] => [
    mean(points, point => point[0])!,
    mean(points, point => point[1])!
  ]
  const [a, b] = [middle(here), middle(there)]
  const spread = (points: typeof there | typeof here, [x, y]: [number, number]): number =>
    sum(points, point => Math.hypot(point[0] - x, point[1] - y))
  const scale = spread(there, b) / spread(here, a)
  const [x, y] = [(b[0] - scale * a[0]) / (1 - scale), (b[1] - scale * a[1]) / (1 - scale)]
  return f => {
    const k = scale ** f
    return `translate(${fx(x * (1 - k))} ${fx(y * (1 - k))}) scale(${k.toFixed(4)})`
  }
}

/**
 * Copies of the casebook's plate and slide 9's shore in `cover`, the shore cut
 * to the card that becomes the inset's frame.
 */
function insetOf({ from, to }: Reading, cover: Element) {
  const shore = from.querySelector('.tk-tg-shore')!
  const inset = node('g', {}, cover)
  const plate = to.querySelector('.plate')
  if (plate) {
    const stood = node('g', { transform: `translate(0 ${LOCATOR_DROP})` }, inset)
    const paper = inked(to.querySelector('rect.tk-card')!) as SVGElement
    paper.style.stroke = 'none'
    stood.append(paper, inked(plate))
  }
  const cut = uid('inset')
  const clip = node('rect', { rx: 14 }, node('clipPath', { clipPathUnits: 'userSpaceOnUse', id: cut }, cover))
  const map = node('g', {}, node('g', { 'clip-path': `url(#${cut})` }, cover))
  const kept = shore.parentElement!
  const placed = kept.parentElement!
  const feathered = node('g', { mask: placed.parentElement!.getAttribute('mask')! }, map)
  const fitted = { 'clip-path': kept.getAttribute('clip-path')!, transform: placed.getAttribute('transform')! }
  node('g', fitted, feathered).append(inked(shore))
  const card = node('rect', { fill: 'none', rx: 14, stroke: frame.INK, 'stroke-opacity': 0.2 }, cover)
  for (const [key, value] of Object.entries(waiting)) card.setAttribute(key, String(value))
  return { card, clip, inset, map, shore }
}

/**
 * A painter of the count of misses, which flies from its label to the head of
 * the column.
 */
function counted({ from, incoming, outgoing, to }: Reading, cover: Element): (ms: number) => void {
  const source = [...from.querySelectorAll('.tk-is-apricot')].findLast(part => part.textContent === '4')!
  const figure = frame.bounds(source, outgoing)
  const look = getComputedStyle(source)
  const size = Number(look.fontSize.replace('px', '')) || 60
  /* The count lands on the cover's own figure, at the size that one stands. */
  const stands = to.querySelector('text[data-cover]')!
  const landing = frame.bounds(stands, incoming)
  const landed = Number(getComputedStyle(stands).fontSize.replace('px', '')) || 140
  const count = node('text', { 'dominant-baseline': 'central', 'text-anchor': 'middle', text: '4' }, cover)
  count.style.fontFamily = look.fontFamily
  count.style.fontWeight = look.fontWeight
  return ms => {
    const u = frame.move(ms, 225, 2075)
    /* The words beside the count go ahead of the rest of their slide, which fades over them. */
    const kept = 1 - frame.move(ms, 80, 580)
    away(source.parentElement, false, kept && kept / (1 - frame.move(ms, 80, 730)))
    away(source)
    count.setAttribute('x', fx(lerp(figure.cx, landing.cx, u)))
    count.setAttribute('y', fx(lerp(figure.cy, landing.cy, u)))
    count.setAttribute('font-size', fx(size * (landed / size) ** u))
    count.style.fill = `color-mix(in srgb, ${frame.INK} ${fx(100 * frame.move(u, 0.3, 0.75))}%, ${look.fill})`
  }
}

/**
 * The mark one card of slide 9 leaves: its label goes, and its star flies to
 * its place in the column.
 *
 * Args:
 *   chip : The card's chip.
 *   cover : The veil's group the mark is drawn in.
 *   i : The mark's place in the column.
 *   spot : The inset's pin the mark rings.
 *   start : Where the mark sets out from, and the star it sets out with.
 */
function marked(
  chip: Element,
  cover: Element,
  i: number,
  spot: readonly [number, number],
  start: { end: readonly [number, number]; site: { cx: number; cy: number; star: Element } | undefined }
) {
  const label = node('g', {}, cover)
  const tag = chip.parentElement!
  const lead = tag.previousElementSibling!
  const { end, site } = start
  const [sx, sy] = site ? [site.cx, site.cy] : end
  label.append(inked(lead), inked(tag))
  const ring = node(
    'circle',
    { cx: spot[0], cy: spot[1], r: 7, fill: frame.PAPER, stroke: SHOWN_APRICOT, 'stroke-width': 3 },
    cover
  )
  const flown = node('g', {}, cover)
  if (site) flown.append(inked(site.star))
  const mark = missed(cover)
  return (held: string, ms: number, shown: string): void => {
    const u = frame.move(ms, 382 + 70 * i, 2232 + 70 * i)
    ring.setAttribute('transform', held)
    /* West to east, each star turns into its ring as its flight gets going. */
    const pinned = site ? cubicOut((ms - 1307 - 70 * i) / 200) : frame.move(ms, 250, 650)
    away(tag)
    away(lead)
    away(site?.star)
    label.style.opacity = opacityOf(1 - frame.move(u, 0, 0.4))
    ring.style.opacity = shown
    const [ax, ay] = [lerp(sx, 119.5 + 60 * i, u), lerp(sy, 550, u)]
    const at = `${fx(ax)} ${fx(ay)}`
    label.setAttribute('transform', `translate(${fx(ax - sx)} ${fx(ay - sy)})`)
    const settled = frame.move(ms, 1450 + 70 * i, 1900 + 70 * i)
    mark.setAttribute('transform', `translate(${at}) scale(${lerp(1.1, 1, settled).toFixed(3)})`)
    mark.style.opacity = opacityOf(pinned)
    flown.setAttribute('transform', `translate(${at})`)
    flown.style.opacity = opacityOf(1 - pinned)
  }
}

/**
 * The marks of slide 9's four cards, west to east, each starting at the star
 * nearest the end of its card's leader.
 */
function marksOf({ from, outgoing }: Reading, cover: Element, pins: (readonly [number, number])[]) {
  const cards = [...from.querySelectorAll('.tk-tg-chip')]
    .map(chip => Object.assign(frame.bounds(chip, outgoing), { chip }))
    .toSorted((a, b) => a.cx - b.cx)
  const sited = [...from.querySelectorAll('[data-far]')].map(star =>
    Object.assign(frame.bounds(star, outgoing), { star })
  )
  const starts = cards.map(({ chip, cx, cy }) => {
    const reach = frame.bounds(chip.parentElement!.previousElementSibling!, outgoing)
    const end = [reach.cx > cx ? reach.x + reach.w : reach.x, reach.cy > cy ? reach.y + reach.h : reach.y] as const
    const site = least(sited, one => Math.hypot(one.cx - end[0], one.cy - end[1]))
    return { end, site }
  })
  /* The westmost mark leaves from its neighbor's star, so two set out together. */
  return cards.map(({ chip }, i) => marked(chip, cover, i, pins[[3, 0, 1, 2][i]!]!, starts[Math.max(i, 1)]!))
}

/**
 * The coast closes into the casebook's inset, the count flies to the head of
 * the column, and the four misses leave their labels to stand under it.
 */
export function locator(parts: Reading): (ms: number) => void {
  const { layer, to } = parts
  const pins = [...to.querySelector('rect.tk-card')!.parentElement!.querySelectorAll('circle[r="4"]')].map(
    pin => [Number(pin.getAttribute('cx')), Number(pin.getAttribute('cy')) + LOCATOR_DROP] as const
  )
  const cover = node('g', {}, layer)
  const { card, clip, inset, map, shore } = insetOf(parts, cover)
  const count = counted(parts, cover)
  const marks = marksOf(parts, cover, pins)
  const arrived = [...to.querySelectorAll('[data-cover]')]
  const own = to.querySelector('rect.tk-card')!.parentElement
  const zoom = zoomed(pins)
  return ms => {
    const f = frame.move(ms, 300, 2150)
    away(shore)
    for (const part of arrived) away(part, ms < 2250)
    /* By opacity, since the veil's copy of the plate is cut by the clips the slide's own inset holds. */
    away(own, false, ms < 2250 ? 0 : 1)
    map.setAttribute('transform', zoom(f))
    /* One share behind the shore, the frame lands on the inset as the shore does. */
    const held = zoom(f - 1)
    for (const part of [clip, card, inset]) part.setAttribute('transform', held)
    const shut = frame.move(ms, 300, 1700)
    const [cut0, cut1] = [lerp(-200, waiting.x, shut), lerp(-400, waiting.y, shut)]
    clip.setAttribute('x', fx(cut0))
    clip.setAttribute('y', fx(cut1))
    clip.setAttribute('width', fx(lerp(schemas.W + 200, waiting.x + waiting.width, shut) - cut0))
    clip.setAttribute('height', fx(lerp(schemas.H + 200, waiting.y + waiting.height, shut) - cut1))
    /* The inset comes up as slide 9's shore fades off it. */
    const shown = opacityOf(frame.move(f, 0.3, 0.75))
    card.style.opacity = shown
    inset.style.opacity = shown
    map.style.opacity = opacityOf(1 - frame.move(f, 0.45, 0.9))
    count(ms)
    for (const paint of marks) paint(held, ms, shown)
  }
}
