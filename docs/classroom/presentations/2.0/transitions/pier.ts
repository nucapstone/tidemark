/**
 * The trace lifts into the gauge on the pier. The next shot swings overhead
 * and pulls out to the globe with Portland under the pier.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'

import { H, W }               from '../../stage/schemas.ts'
import { down, opacityOf }    from '../../stage/svg.ts'
import { away, type Reading } from '../../transition/take.ts'
import { G }                  from '../slides/cutaway.ts'
import { fx }                 from '../slides/motion.ts'
import { globe }              from '../slides/sphere.ts'
import { GLOBE, VIEWS }       from '../slides/studies.ts'
import * as frame             from './frame.ts'

const MID = G.piles[1]

/**
 * The apricot trace becomes the sensor as the post splits into three piles.
 * The pulses at 978, 1128 and 1278 ms set their feet on the bed.
 */
export function pier({ from, layer, outgoing }: Reading): frame.Moment {
  const mark    = from.querySelector('.tk-head-lab')!
  const head    = frame.bounds(mark, outgoing)
  const water   = node('rect', { fill: frame.BLUE, opacity: 0.24, width: W, x: 0 }, layer)
  const datum   = node('path', { stroke: frame.BLUE, 'stroke-dasharray': '12 8', 'stroke-width': 2 }, layer)
  const wood    = node('path', { fill: 'none', stroke: frame.INK, 'stroke-width': 12 }, layer)
  const sensor  = node('circle', { fill: frame.APRICOT }, layer)
  const strikes = [978, 1128, 1278]
  return (ms, next, last) => {
    const lift   = frame.move(ms, 137, 978)
    const reach  = frame.move(ms, 910, 1576)
    const spread = frame.move(ms, 660, 1278)
    const x      = lerp(head.cx, MID, lift)
    const y      = lerp(head.cy, G.deckY, lift)
    const floor  = lerp(y, G.datum, lift)
    const surf   = lerp(G.bed, G.surf, frame.move(ms, 1130, 1895))
    const piles  = G.piles.map((at, i) => {
      const start = lerp(x, at, spread)
      const stop  = lerp(floor, G.bed, frame.move(ms, 800, strikes[i]!))
      return `M${fx(start)} ${fx(y)}V${fx(stop)}`
    })
    const arm    = lerp(x, G.sensor.x, reach)
    const deck   = `M${fx(lerp(x, G.deck[0], spread))} ${fx(y)}H${fx(arm)}`
    const end    = lerp(y, G.sensor.y, reach)
    away(mark)
    frame.dot(sensor, arm, end, lerp(head.w / 2, 14, lift))
    wood.setAttribute('d', piles.join('') + deck + `V${fx(end)}`)
    datum.setAttribute('d', `M${fx(lerp(x, 80, spread))} ${fx(floor)}H${fx(lerp(x, 1520, spread))}`)
    water.setAttribute('y', fx(surf))
    water.setAttribute('height', fx(G.bed - surf))
    last.style.transform = `translateY(${down(50 * frame.move(ms, 0, 1080))})`
    last.style.opacity   = opacityOf(1 - frame.move(ms, 96, 912))
    next.style.opacity   = opacityOf(frame.move(ms, 720, 1560))
    layer.style.opacity  = opacityOf(1 - frame.move(ms, 1895, 2330))
  }
}

/**
 * The overhead view rests between the two mallets. The scale falls by the
 * same factor for each equal step of the pull back to Portland.
 */
export function planet({ layer }: Reading): frame.Moment {
  const [x, y] = globe(VIEWS[0]!, GLOBE.r)(-70.25, 43.66)
  const sea    = node('rect', { fill: frame.BLUE, opacity: 0.2, width: W }, layer)
  const plan   = node('g', {}, layer)
  const floor  = node('rect', { fill: frame.INK, width: G.deck[1] - G.deck[0], x: G.deck[0] }, plan)
  const posts  = G.piles.flatMap(cx => [-1, 1].map(side => ({
    cap: node('circle', { cx, fill: frame.PAPER, r: 7, stroke: frame.INK, 'stroke-width': 2 }, plan),
    side
  })))
  const sensor = node('circle', { cx: G.sensor.x, fill: frame.APRICOT, r: 13 }, plan)
  const legs   = node('path', { stroke: frame.INK, 'stroke-width': 11 }, plan)
  const center = H / 2
  return (ms, next, last) => {
    const turn   = frame.move(ms, 36, 990)
    const pull   = frame.move(ms, 1758, 3126)
    const zoom   = 48 ** (1 - pull)
    const span   = (zoom - 1) / 47
    const depth  = lerp(12, 84, turn)
    const at     = lerp(G.deckY, center, turn)
    const top    = fx(lerp(G.surf, 0, turn))
    const tx     = fx(lerp(x, MID, span))
    const ty     = fx(lerp(y, center, span))
    const foot   = fx(lerp(G.bed, center, turn))
    sea.setAttribute('height', fx(lerp(G.bed - G.surf, H, turn)))
    sea.setAttribute('y', top)
    sea.style.opacity = opacityOf(0.2 * (1 - frame.move(ms, 1758, 2010)))
    floor.setAttribute('height', fx(depth))
    floor.setAttribute('y', fx(at - depth / 2))
    legs.setAttribute('d', G.piles.map(px => `M${px} ${fx(at)}V${foot}`).join(''))
    for (const { cap, side } of posts) cap.setAttribute('cy', fx(at + side * (depth / 2 - 6)))
    sensor.setAttribute('cy', fx(lerp(G.sensor.y, center, turn)))
    plan.setAttribute('transform', `translate(${tx} ${ty}) scale(${zoom / 48}) translate(-${MID} -${center})`)
    plan.style.opacity         = opacityOf(frame.move(ms, 0, 400) * (1 - clamp((pull - 0.5) * 4)))
    last.style.opacity         = opacityOf(1 - frame.move(ms, 0, 550))
    next.style.opacity         = opacityOf(frame.move(ms, 1758, 2040))
    next.style.transformOrigin = frame.origin(x, y)
    next.style.transform       = `scale(${zoom})`
  }
}
