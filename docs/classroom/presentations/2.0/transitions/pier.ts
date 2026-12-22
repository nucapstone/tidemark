/**
 * Slide 2's gauge grows into the pier. The next shot swings overhead and pulls
 * out to the globe with Portland under the pier.
 */
import { clamp, cubicOut, lerp, node } from '@tidemark/kit/drawing'

import { H, W } from '../../stage/schemas.ts'
import { down, opacityOf } from '../../stage/svg.ts'
import { away, type Reading } from '../../transition/take.ts'
import { G } from '../slides/cutaway.ts'
import { fx } from '../slides/motion.ts'
import { globe } from '../slides/sphere.ts'
import { GLOBE, VIEWS } from '../slides/studies.ts'
import * as frame from './frame.ts'

/**
 * One part of slide 3's pier and the transform it takes at a time in
 * milliseconds.
 */
interface Raised {
  grow: (ms: number) => string
  part: Element
}

/**
 * The lines of slide 3's pier that stand outside its two groups.
 */
const LINES =
  '.tk-water, .tk-line-datum, .tk-line-wood, .tk-line-surface, ' +
  `path[d^="M0 ${G.bed}H"], path[d^="M16 ${G.bed}l"], path[d^="M${G.deck[1]} "]`
const MID = G.piles[1]
/**
 * The times in milliseconds of the sound's notes, each the landing of one part.
 */
const NOTES = { datum: 978, left: 1128, right: 1278, sensor: 1576, swell: 1895, tone: 137 }

/**
 * The transform scaling by `sx` and `sy` about the point at (`x`, `y`).
 */
const about = (sx: number, sy: number, x: number, y: number): string =>
  `translate(${fx(x * (1 - sx))} ${fx(y * (1 - sy))}) scale(${sx.toFixed(4)} ${sy.toFixed(4)})`

/**
 * The share of a flight from `start` that first comes within 3% of its place on
 * `note`, its speed ramped in from zero over 30 ms and out to zero at its end.
 *
 * Args:
 *   note  : The time the flight lands.
 *   over  : The overshoot, from none at 0 to 13% at -3.
 *   start : The time the flight leaves.
 */
function flight(note: number, over: number, start: number): (ms: number) => number {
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
 * Slide 3's pier in paint order, each part growing out of slide 2's gauge: the
 * datum and bed out from the gauge's datum, the middle pile out of its post, the
 * other piles off the middle one, the sensor out of the gauge's sensor on the
 * arm's end, the water up from the datum, and every other part out of the middle
 * pile's top.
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
  const lift = flight(NOTES.datum, 0, NOTES.tone)
  const left = flight(NOTES.left, -3, NOTES.datum)
  const right = flight(NOTES.right, -3, NOTES.left)
  const seat = flight(NOTES.sensor, -2, NOTES.right)
  const rise = flight(NOTES.swell, -1.5, NOTES.sensor)
  const spread =
    (level: number) =>
    (ms: number): string => {
      const f = lift(ms)
      return `translate(${fx(datum.cx * (1 - f))} ${fx((datum.cy - level) * (1 - f))}) scale(${f.toFixed(4)} 1)`
    }
  const stand = (ms: number): string => {
    const f = lift(ms)
    const tall = lerp(post.h, long, f) / long
    const x = lerp(post.cx, MID, f) - MID * f
    const y = lerp(post.y, head, f) - head * tall
    return `translate(${fx(x)} ${fx(y)}) scale(${f.toFixed(4)} ${tall.toFixed(4)})`
  }
  const rules: [string, Raised['grow']][] = [
    ['.tk-line-datum', spread(G.datum)],
    [`path[d^="M0 ${G.bed}H"], path[d^="M16 ${G.bed}l"]`, spread(G.bed)],
    [`rect.tk-wood[x="${MID}"]`, stand],
    [`rect.tk-wood[x="${G.piles[0]}"]`, ms => about(left(ms), 1, axis, 0)],
    [`rect.tk-wood[x="${G.piles[2]}"]`, ms => about(right(ms), 1, axis, 0)],
    ['.tk-gauge', ms => about(seat(ms), seat(ms), sensor, G.deckY)],
    ['.tk-water, .tk-line-surface', ms => about(1, rise(ms), 0, G.datum)]
  ]
  const spring: Raised['grow'] = ms => about(right(ms), right(ms), axis, head)
  return children
    .flatMap(child => (child === wood || child === horn ? [...child.children] : child.matches(LINES) ? [child] : []))
    .map(part => ({ grow: rules.find(([selector]) => part.matches(selector))?.[1] ?? spring, part }))
}

/**
 * The gauge slide 2 closes on lifts out and grows, seating its datum on the
 * pier's as that datum and the bed run out to their whole width. Its post stands
 * as the middle pile on the pulse at 978 ms, the other two split off it by 1128
 * and 1278 ms, the sensor seats on the arm's end, and the water fills in. Every
 * part is a copy of slide 3's own, which stays hidden until the take hands over,
 * and the rest of slide 3's drawing fades in once the sensor seats.
 */
export function pier({ from, layer, outgoing, to }: Reading): frame.Moment {
  const art = from.querySelector('[data-mark=gauge]')!
  const post = frame.bounds(art.querySelector('.tk-close-post')!, outgoing)
  const datum = frame.bounds(art.querySelector('.tk-close-datum')!, outgoing)
  const sensor = frame.bounds(art.querySelector('.tk-close-sensor')!, outgoing)
  const mid = to.querySelector(`rect.tk-wood[x="${MID}"]`)!
  const axis = MID + Number(mid.getAttribute('width')) / 2
  // The scale that sets the sensor at the deck's height once the datum is on the pier's.
  const grown = (G.datum - G.deckY) / (datum.cy - sensor.cy)
  const children = [...to.children]
  const pieces = raised(children, datum, post, axis + (sensor.cx - post.cx) * grown)
  // The gauge is carried under the pier, so the middle pile shows as it grows out of the post.
  const carried = node('g', { class: 'tk-readers' }, layer)
  const built = node('g', { class: 'tk-measurement' }, layer)
  const copies = pieces.map(({ grow, part }) => {
    const holder = node('g', {}, built)
    const copy = part.cloneNode(true) as Element
    const wave = part.matches('.tk-water, .tk-line-surface')
    holder.append(copy)
    return { copy, grow, holder, part, wave }
  })
  const rest = children.filter(
    child =>
      !child.matches(`defs, text, .tk-blue, ${LINES}`) &&
      child.querySelector(':scope > rect.tk-wood, :scope > .tk-light, .tk-title') === null
  )
  carried.append(art.cloneNode(true))
  const lift = flight(NOTES.datum, 0, NOTES.tone)
  return (ms, next, last) => {
    const f = lift(ms)
    const tx = (axis - post.cx * grown) * f
    const ty = (G.datum - datum.cy * grown) * f
    away(art)
    carried.setAttribute('transform', `translate(${fx(tx)} ${fx(ty)}) scale(${lerp(1, grown, f).toFixed(4)})`)
    carried.style.opacity = opacityOf(1 - frame.move(ms, 978, 1118))
    for (const { copy, grow, holder, part, wave } of copies) {
      away(part)
      if (wave) copy.setAttribute('d', part.getAttribute('d')!)
      holder.setAttribute('transform', grow(ms))
    }
    for (const part of rest) away(part, ms < NOTES.sensor, frame.move(ms, NOTES.sensor, NOTES.swell))
    last.style.transform = `translateY(${down(50 * frame.move(ms, 0, 1080))})`
    last.style.opacity = opacityOf(1 - frame.move(ms, 96, 912))
    next.style.opacity = opacityOf(cubicOut((ms - 720) / 840))
  }
}

/**
 * The overhead view rests between the two mallets. The scale falls by the
 * same factor for each equal step of the pull back to Portland.
 */
export function planet({ layer }: Reading): frame.Moment {
  const [x, y] = globe(VIEWS[0]!, GLOBE.r)(-70.25, 43.66)
  const sea = node('rect', { fill: frame.BLUE, opacity: 0.2, width: W }, layer)
  const plan = node('g', {}, layer)
  const floor = node('rect', { fill: frame.INK, width: G.deck[1] - G.deck[0], x: G.deck[0] }, plan)
  const posts = G.piles.flatMap(cx =>
    [-1, 1].map(side => ({
      cap: node('circle', { cx, fill: frame.PAPER, r: 7, stroke: frame.INK, 'stroke-width': 2 }, plan),
      side
    }))
  )
  const sensor = node('circle', { cx: G.sensor.x, fill: frame.APRICOT, r: 13 }, plan)
  const legs = node('path', { stroke: frame.INK, 'stroke-width': 11 }, plan)
  const center = H / 2
  return (ms, next, last) => {
    const turn = frame.move(ms, 36, 990)
    const pull = frame.move(ms, 1758, 3126)
    const zoom = 48 ** (1 - pull)
    const span = (zoom - 1) / 47
    const depth = lerp(12, 84, turn)
    const at = lerp(G.deckY, center, turn)
    const top = fx(lerp(G.surf, 0, turn))
    const tx = fx(lerp(x, MID, span))
    const ty = fx(lerp(y, center, span))
    const foot = fx(lerp(G.bed, center, turn))
    sea.setAttribute('height', fx(lerp(G.bed - G.surf, H, turn)))
    sea.setAttribute('y', top)
    sea.style.opacity = opacityOf(0.2 * (1 - frame.move(ms, 1758, 2010)))
    floor.setAttribute('height', fx(depth))
    floor.setAttribute('y', fx(at - depth / 2))
    legs.setAttribute('d', G.piles.map(px => `M${px} ${fx(at)}V${foot}`).join(''))
    for (const { cap, side } of posts) cap.setAttribute('cy', fx(at + side * (depth / 2 - 6)))
    sensor.setAttribute('cy', fx(lerp(G.sensor.y, center, turn)))
    plan.setAttribute('transform', `translate(${tx} ${ty}) scale(${zoom / 48}) translate(-${MID} -${center})`)
    plan.style.opacity = opacityOf(frame.move(ms, 0, 400) * (1 - clamp((pull - 0.5) * 4)))
    last.style.opacity = opacityOf(1 - frame.move(ms, 0, 550))
    next.style.opacity = opacityOf(frame.move(ms, 1758, 2040))
    next.style.transformOrigin = frame.origin(x, y)
    next.style.transform = `scale(${zoom})`
  }
}
