/**
 * Slide 2's gauge grows into slide 3's pier.
 */
import { clamp, cubicOut, lerp, node } from '@tidemark/kit/drawing'

import { down, opacityOf } from '../../stage/svg.ts'
import { afterwards, away, type Reading } from '../../transition/take.ts'
import { G } from '../slides/cutaway.ts'
import { fx } from '../slides/motion.ts'
import * as frame from './frame.ts'

/**
 * One part of the pier copied into the take's layer, under the group that takes
 * its transform.
 */
interface Copy extends Raised {
  copy: Element
  holder: Element
  live: boolean
}

/**
 * One part of slide 3's pier and the transform it takes at a time in
 * milliseconds.
 */
interface Raised {
  grow: (ms: number) => string
  part: Element
}

/**
 * The parts of the radar's sounding and the water, whose shapes the slide sets
 * as it draws.
 */
const LIVE = '.tk-water, .tk-line-surface, .tk-cone, .tk-ping'
/**
 * The parts of slide 3's pier that stand outside its two groups.
 */
const LINES = `${LIVE}, .tk-line-wood, path[d^="M0 ${G.bed}H"], path[d^="M${G.deck[1]} "]`
const MID = G.piles[1]
/**
 * The times in milliseconds of the sound's notes, each the landing of one part.
 */
const NOTES = { datum: 978, left: 1128, right: 1278, sensor: 1576, swell: 1895, tone: 137 }
/**
 * How far slide 2 sinks, in the stage's units: 50 lines of a picture 1080 tall.
 */
const SINK = 50 / 1.2

/**
 * The transform scaling by `sx` and `sy` about the point at (`x`, `y`).
 */
const about = (sx: number, sy: number, x: number, y: number): string =>
  `translate(${fx(x * (1 - sx))} ${fx(y * (1 - sy))}) scale(${sx.toFixed(4)} ${sy.toFixed(4)})`

/**
 * Copies one part into `built`, inside a group of its own.
 */
function copied(built: Element, { grow, part }: Raised): Copy {
  const holder = node('g', {}, built)
  const copy = part.cloneNode(true) as Element
  holder.append(copy)
  return { copy, grow, holder, live: part.matches(LIVE), part }
}

/**
 * The share of a flight from `start` that first comes within 3% of its place on
 * `note`, its speed ramped in from zero over 30 ms and out to zero at its end.
 *
 * Args:
 *   note  : The time the flight lands.
 *   over  : The overshoot, from none at 0 to 13% at -3.
 *   start : The time the flight leaves.
 */
function glide(note: number, over: number, start: number): (ms: number) => number {
  const ease = (w: number): number => 1 - (1 - w) ** 2 * (1 + over * w)
  const ramp = 30
  let low = 0
  let high = 1
  for (let step = 0; step < 40; step++) {
    const middle = (low + high) / 2
    if (ease(middle) < 0.97) low = middle
    else high = middle
  }
  const length = (note - start - ramp / 2) / high + ramp / 2
  const share = ramp / length
  return ms => {
    const x = clamp((ms - start) / length)
    return ease((x <= share ? (x * x) / (2 * share) : x - share / 2) / (1 - share / 2))
  }
}

/**
 * The selector of one pile and its outline, which move as one.
 */
function pile(x: number): string {
  return `rect.tk-wood[x="${x}"], .tk-line-pile[d^="M${x} "]`
}

/**
 * Sets `name` on `part` where it differs, since WebKit draws an SVG part again
 * after any write of one of its attributes, the same value included.
 */
function put(part: Element, name: string, value: string): void {
  if (part.getAttribute(name) !== value) part.setAttribute(name, value)
}

/**
 * Slide 3's pier in paint order, each part growing out of slide 2's gauge: the
 * bed out from the gauge's datum, the middle pile out of its post, the other
 * piles off the middle one, the sensor out of the gauge's sensor on the arm's
 * end, the water up from the bed, and every other part, the radar's sounding
 * among them, out of the middle pile's top.
 *
 * Args:
 *   children : The top-level parts of slide 3's drawing.
 *   datum    : Where the gauge's datum stands on slide 2.
 *   post     : Where the gauge's post stands on slide 2.
 *   sensor   : The sensor's center across the slide once the gauge is lifted.
 */
function raised(
  children: Element[],
  datum: ReturnType<typeof frame.bounds>,
  post: ReturnType<typeof frame.bounds>,
  sensor: number
): Raised[] {
  const wood = children.find(child => child.querySelector(':scope > rect.tk-wood') !== null)!
  const horn = children.find(child => child.querySelector(':scope > .tk-light') !== null)!
  const mid = wood.querySelector(`rect.tk-wood[x="${MID}"]`)!
  const axis = MID + Number(mid.getAttribute('width')) / 2
  const head = Number(mid.getAttribute('y'))
  const long = Number(mid.getAttribute('height'))
  const lift = glide(NOTES.datum, 0, NOTES.tone)
  const left = glide(NOTES.left, -3, NOTES.datum)
  const right = glide(NOTES.right, -3, NOTES.left)
  const seat = glide(NOTES.sensor, -2, NOTES.right)
  const rise = glide(NOTES.swell, -1.5, NOTES.sensor)
  const spread = (ms: number): string => {
    const f = lift(ms)
    return `translate(${fx(datum.cx * (1 - f))} ${fx((datum.cy - G.bed) * (1 - f))}) scale(${f.toFixed(4)} 1)`
  }
  const stand = (ms: number): string => {
    const f = lift(ms)
    const tall = lerp(post.h, long, f) / long
    const x = lerp(post.cx, MID, f) - MID * f
    const y = lerp(post.y, head, f) - head * tall
    return `translate(${fx(x)} ${fx(y)}) scale(${f.toFixed(4)} ${tall.toFixed(4)})`
  }
  const rules: [string, Raised['grow']][] = [
    [`path[d^="M0 ${G.bed}H"]`, spread],
    [pile(MID), stand],
    [pile(G.piles[0]), ms => about(left(ms), 1, axis, 0)],
    [pile(G.piles[2]), ms => about(right(ms), 1, axis, 0)],
    ['.tk-gauge', ms => about(seat(ms), seat(ms), sensor, G.deckY)],
    ['.tk-water, .tk-line-surface', ms => about(1, rise(ms), 0, G.bed)]
  ]
  const spring: Raised['grow'] = ms => about(right(ms), right(ms), axis, head)
  return children
    .flatMap(child => (child === wood || child === horn ? [...child.children] : child.matches(LINES) ? [child] : []))
    .map(part => ({ grow: rules.find(([selector]) => part.matches(selector))?.[1] ?? spring, part }))
}

/**
 * The gauge slide 2 closes on lifts out and grows, its word "Datum" as written,
 * seating its datum on the pier's bed as the bed runs out to its whole width.
 * Its post stands as the middle pile on the pulse at 978 ms, the other two split
 * off it by 1128 and 1278 ms, the sensor seats on the arm's end, and the water
 * fills in. Every part is a copy of slide 3's own, which stays hidden until the
 * take hands over, the seabed's hatching waits for the handover, and the datum
 * line comes in with the rest of the slide.
 */
export function pier({ from, incoming, layer, outgoing, to }: Reading): frame.Moment {
  const stand = (): void => {
    incoming.style.willChange = ''
    outgoing.style.willChange = ''
  }
  const art = from.querySelector('[data-mark=gauge]')!
  const post = frame.bounds(art.querySelector('[data-close=post]')!, outgoing)
  const datum = frame.bounds(art.querySelector('[data-close=datum]')!, outgoing)
  const sensor = frame.bounds(art.querySelector('[data-close=sensor]')!, outgoing)
  const mid = to.querySelector(`rect.tk-wood[x="${MID}"]`)!
  const axis = MID + Number(mid.getAttribute('width')) / 2
  // The scale that sets the sensor at the deck's height once the datum is on the bed.
  const grown = (G.bed - G.deckY) / (datum.cy - sensor.cy)
  const children = [...to.children]
  const pieces = raised(children, datum, post, axis + (sensor.cx - post.cx) * grown)
  // The gauge is carried under the pier, so the middle pile shows as it grows out of the post.
  const carried = node('g', { class: from.getAttribute('class')! }, layer)
  const built = node('g', { class: to.getAttribute('class')! }, layer)
  const copies = pieces.map(piece => copied(built, piece))
  const hatch = to.querySelector('.tk-line-hatch')!
  const rest = children.filter(
    child =>
      !child.matches(`defs, text, .tk-blue, .tk-line-datum, .tk-line-hatch, ${LINES}`) &&
      child.querySelector(':scope > rect.tk-wood, :scope > .tk-light, .tk-title') === null
  )
  const gauge = art.cloneNode(true) as Element
  gauge.querySelector<SVGTextElement>('text')!.style.textTransform = 'none'
  carried.append(gauge)
  const lift = glide(NOTES.datum, 0, NOTES.tone)
  return (ms, next, last) => {
    const f = lift(ms)
    const tx = (axis - post.cx * grown) * f
    const ty = (G.bed - datum.cy * grown) * f
    afterwards(stand)
    // Each slide is painted once into a layer of its own, which the sink and the fades only move and blend.
    last.style.willChange = 'transform, opacity'
    next.style.willChange = 'opacity'
    // Some of the gauge's lines set their own visibility, which a hidden group does not override.
    away(art, false, 0)
    put(carried, 'transform', `translate(${fx(tx)} ${fx(ty)}) scale(${lerp(1, grown, f).toFixed(4)})`)
    carried.style.opacity = opacityOf(1 - frame.move(ms, 978, 1118))
    for (const { copy, grow, holder, live, part } of copies) {
      away(part)
      if (live) {
        const { opacity, strokeOpacity } = (part as SVGElement).style
        put(copy, 'd', part.getAttribute('d')!)
        Object.assign((copy as SVGElement).style, { opacity: opacity, strokeOpacity: strokeOpacity })
      }
      put(holder, 'transform', grow(ms))
    }
    away(hatch)
    for (const part of rest) away(part, ms < NOTES.sensor, frame.move(ms, NOTES.sensor, NOTES.swell))
    last.style.transform = `translateY(${down(SINK * frame.move(ms, 0, 1080))})`
    last.style.opacity = opacityOf(1 - frame.move(ms, 96, 912))
    next.style.opacity = opacityOf(cubicOut((ms - 720) / 840))
  }
}
