/**
 * Slide 2's gauge grows into the pier. The next shot swings overhead and pulls
 * out to the globe with Portland under the pier.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'

import { H, W } from '../../stage/schemas.ts'
import { down, opacityOf } from '../../stage/svg.ts'
import { away, type Reading } from '../../transition/take.ts'
import { G } from '../slides/cutaway.ts'
import { fx } from '../slides/motion.ts'
import { globe } from '../slides/sphere.ts'
import { GLOBE, VIEWS } from '../slides/studies.ts'
import * as frame from './frame.ts'

const MID = G.piles[1]

/**
 * The gauge slide 2 closes on lifts out and grows, seating its datum on the
 * pier's as that datum runs out to its whole width. Its post stands as the
 * middle pile on the pulse at 978 ms, the other two split off it by 1128 and
 * 1278 ms, and the sensor seats on the arm's end.
 */
export function pier({ from, layer, outgoing }: Reading): frame.Moment {
  const art    = from.querySelector('[data-mark=gauge]')!
  const post   = frame.bounds(art.querySelector('.tk-close-post')!, outgoing)
  const datum  = frame.bounds(art.querySelector('.tk-close-datum')!, outgoing)
  const sensor = frame.bounds(art.querySelector('.tk-close-sensor')!, outgoing)
  // The scale that sets the sensor at the deck's height once the datum is on the pier's.
  const grown   = (G.datum - G.deckY) / (datum.cy - sensor.cy)
  const water   = node('rect', { fill: frame.BLUE, width: W, x: 0 }, layer)
  const level   = node('path', { stroke: frame.BLUE, 'stroke-dasharray': '12 8', 'stroke-width': 2 }, layer)
  const wood    = node('path', { fill: 'none', stroke: frame.INK, 'stroke-width': 12 }, layer)
  const seated  = node('circle', { fill: frame.APRICOT }, layer)
  const carried = node('g', { class: 'tk-readers' }, layer)
  carried.append(art.cloneNode(true))
  return (ms, next, last) => {
    const lift  = frame.move(ms, 137, 978)
    const left  = frame.move(ms, 978, 1128)
    const right = frame.move(ms, 1128, 1278)
    const seat  = frame.move(ms, 1278, 1576)
    const shown = frame.move(ms, 978, 1118)
    const x     = lerp(post.cx, MID, lift)
    const top   = lerp(post.y, G.deckY, lift)
    const foot  = lerp(post.y + post.h, G.bed, lift)
    const piles = [x, lerp(x, G.piles[0], left), lerp(x, G.piles[2], right)]
    const reach = lerp(x, G.sensor.x, right)
    const drop  = lerp(top, G.sensor.y, right)
    const deck  = `M${fx(lerp(x, G.deck[0], right))} ${fx(top)}H${fx(reach)}V${fx(drop)}`
    const half  = lerp(datum.w / 2, 720, lift)
    const start = lerp(datum.cx, W / 2, lift) - half
    const tx    = lerp(0, MID - post.cx * grown, lift)
    const ty    = lerp(0, G.datum - datum.cy * grown, lift)
    const surf  = lerp(G.datum, G.surf, frame.move(ms, 1576, 1895))
    away(art)
    carried.setAttribute('transform', `translate(${fx(tx)} ${fx(ty)}) scale(${lerp(1, grown, lift).toFixed(4)})`)
    carried.style.opacity = opacityOf(1 - shown)
    wood.setAttribute('d', piles.map(at => `M${fx(at)} ${fx(top)}V${fx(foot)}`).join('') + deck)
    wood.style.opacity = opacityOf(lift)
    level.setAttribute('d', `M${fx(start)} ${fx(lerp(datum.cy, G.datum, lift))}h${fx(2 * half)}`)
    level.style.opacity = opacityOf(lift)
    frame.dot(seated, lerp(MID, G.sensor.x, seat), lerp(G.deckY, G.sensor.y, seat), 14)
    seated.style.opacity = opacityOf(shown)
    water.setAttribute('y', fx(surf))
    water.setAttribute('height', fx(G.bed - surf))
    water.style.opacity = opacityOf(0.24 * frame.move(ms, 1576, 1640))
    last.style.transform = `translateY(${down(50 * frame.move(ms, 0, 1080))})`
    last.style.opacity = opacityOf(1 - frame.move(ms, 96, 912))
    next.style.opacity = opacityOf(frame.move(ms, 720, 1560))
    layer.style.opacity = opacityOf(1 - frame.move(ms, 1895, 2330))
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
