/**
 * The pass rules the laboratory's level book. On the last entry the ring
 * beside Stonington turns into the rim of the globe.
 */
import { clamp, cubicOut, lerp, node } from '@tidemark/kit/drawing'

import { craft } from '../../stage/site.ts'
import * as svg from '../../stage/svg.ts'
import { bezier } from '../../transition/geometry.ts'
import { afterwards, away, type Reading } from '../../transition/take.ts'
import type { Moment } from '../../transition/transition.ts'
import { fx } from '../slides/motion.ts'
import * as frame from './frame.ts'

const BEACONS = [1154, 1284, 1414, 1546]
const FACES = [80, 442, 822, 1202]
const FLASHES = [124, 224, 391, 463, 529, 563, 635, 679, 753, 1200, 1257, 1645]
/**
 * The milliseconds by which the recording's toss runs ahead of slide 6's cue.
 */
const LEAD = 10 / 3
/**
 * The stroke width of the globe's rim as the ring lands on it.
 */
const RIM = 1
const PULSES = [137, 278, 486, 524, 582, 726, 860, 968, 1018, 1066, 1092, 1240, 1498, 1529, 1583, 1638, 1675]
/**
 * The milliseconds at the start of the change into slide 5, before the craft
 * visibly moves, during which that slide is drawn too faint to see.
 */
const WARM = 100

/**
 * One half turn between mallet strikes. The two inner faces keep their
 * angular velocity through the strike. The outer two come to rest.
 */
function turns(ms: number): number {
  const end = FACES.findIndex(at => at > ms)
  if (end < 1) return end === 0 ? 0 : 3
  const a = FACES[end - 1]!
  const h = FACES[end]! - a
  const t = (ms - a) / h
  const x = end === 1 ? 0 : t * (1 - t) ** 2
  const y = end === 3 ? 0 : t ** 2 * (t - 1)
  return end - 1 + (3 - 2 * t) * t ** 2 + ((x + y) * h) / 380
}

/**
 * The opening in the page follows the coin, including the instant the coin
 * stands on edge. The radii and center scale with the frame.
 */
export function coins({ from, incoming, layer, outgoing, to }: Reading): Moment {
  const coin = [...from.querySelectorAll('circle.tk-gauge-target')].at(-1)!
  const start = frame.bounds(coin, outgoing)
  const disc = to.querySelector('.tk-dt-disc')!
  const end = frame.bounds(disc, incoming)
  const ring = node('ellipse', { fill: 'none' }, layer)
  const { stroke: coinInk, strokeWidth } = getComputedStyle(coin)
  const coinWidth = Number(strokeWidth.replace('px', '')) || 2.4
  const heading = [to.querySelector('.tk-title')!.parentElement, to.querySelector('text.tk-halo.tk-end')]
  const r0 = start.w / 2
  const back = (): void => {
    outgoing.style.display = ''
  }
  return (ms, next, last) => {
    const at = ms + LEAD
    const f = frame.move(at, 80, 1440)
    const x = lerp(start.cx, end.cx, f)
    const y = lerp(start.cy, end.cy, f) - 220 * Math.sin(Math.PI * f)
    const ry = r0 * (end.w / 2 / r0) ** f
    const rx = Math.max(0.5, ry * Math.abs(Math.cos(Math.PI * turns(at))))
    const face = Math.max(...FACES.slice(1).map(mallet => Math.exp(-(((at - mallet) / 25) ** 2))))
    const pulse = Math.max(...PULSES.map(beat => Math.exp(-(((at - beat) / 9) ** 2))))
    const flash = Math.max(1 - frame.move(at, 0, 80), face, pulse)
    const radii = `${svg.across(rx)} ${svg.down(ry)}`
    away(coin)
    ring.setAttribute('cx', fx(x))
    ring.setAttribute('cy', fx(y))
    ring.setAttribute('rx', fx(rx))
    ring.setAttribute('ry', fx(ry))
    ring.style.stroke = `color-mix(in srgb, ${frame.INK} ${fx(100 * f)}%, ${coinInk})`
    ring.style.strokeWidth = `${fx(lerp(coinWidth, RIM, f) * (1 + 0.5 * face))}px`
    for (const part of heading) away(part, false, cubicOut(clamp((ms - 1500) / 500)))
    ring.style.opacity = svg.opacityOf((0.75 + 0.25 * flash) * clamp((2000 - at) / 120))
    next.style.clipPath = at < 1480 ? `ellipse(${radii} at ${frame.origin(x, y)})` : ''
    const faded = frame.move(at, 80, 980)
    last.style.opacity = svg.opacityOf(1 - faded)
    last.style.display = faded < 1 ? '' : 'none'
    if (faded === 1) afterwards(back)
  }
}

/**
 * One of slide 5's two rules, with where it stands and the stroke it takes.
 */
type Rule = ReturnType<typeof frame.bounds> & { el: Element; stroke: string; strokeWidth: string }

/**
 * The double rule in the veil, its side run down the column and each other run
 * reaching out as the craft passes it, and a painter of it.
 *
 * Args:
 *   layer : The veil's layer.
 *   rules : The rules of the slide coming in.
 *   side : The rule that runs down the column.
 *   top : The height the craft starts its fall from.
 */
function ruled(layer: Element, rules: readonly Rule[], side: Rule, top: number): (ms: number, y: number) => void {
  const track = node('path', { stroke: side.stroke, 'stroke-width': side.strokeWidth }, layer)
  const headers = rules
    .filter(rule => rule !== side)
    .map(rule => {
      const at = 840 + ((rule.y - top) * 860) / (side.h + 30)
      const length = Math.max(40, (1024 - at) / 0.69)
      const line = node('path', { stroke: rule.stroke, 'stroke-width': rule.strokeWidth }, layer)
      return Object.assign(rule, { at, length, line })
    })
  return (ms, y) => {
    const foot = ms > 840 ? Math.max(side.y, Math.min(y, side.y + side.h)) : side.y
    track.setAttribute('d', `M${side.x} ${side.y}V${fx(foot)}`)
    for (const rule of headers) {
      const run = cubicOut((ms - rule.at) / rule.length)
      rule.line.setAttribute('d', `M${fx(lerp(side.x, rule.x, run))} ${rule.y}h${fx(rule.w * run)}`)
      rule.line.style.opacity = svg.opacityOf(run)
    }
  }
}

/**
 * The ticks that mark the craft's descent, one on each beacon, and a painter
 * of them.
 */
function ticked(layer: Element, side: Rule, fall: (ms: number) => number): (ms: number) => void {
  const width = 1.6 * Number(side.strokeWidth.replace('px', ''))
  const ticks = BEACONS.map(at => ({
    at,
    line: node('path', { stroke: side.stroke, 'stroke-linecap': 'round', 'stroke-width': width }, layer)
  }))
  return ms => {
    for (const { at, line } of ticks) {
      const half = 16 * cubicOut((ms - at) / 20)
      line.setAttribute('d', `M${fx(side.x - half)} ${fx(fall(at))}h${fx(half * 2)}`)
      line.style.opacity = svg.opacityOf(ms >= at && ms < 2000 ? 1 - frame.move(ms, at + 100, at + 280) : 0)
    }
  }
}

/**
 * The craft and the beacon under it, drawn in the veil.
 */
function shipped(layer: Element, stroke: string) {
  const ship = craft(layer, 0.5)
  // The craft's own class sets a finer, filled outline on its parts, which only a part's own style outweighs.
  for (const part of ship.querySelectorAll<SVGElement>('path, rect')) {
    Object.assign(part.style, { fill: 'none', stroke: frame.INK, strokeWidth: '2.2px' })
  }
  const beacon = node('circle', { r: 5 }, layer)
  beacon.style.fill = stroke
  return { beacon, ship }
}

/**
 * The double rule runs out from the crossing on the first beacon. Four
 * shorter ticks mark the craft's descent to the foot of the column, and a
 * small beacon flashes under the craft on each of the pass's sounds.
 */
export function page({ from, incoming, layer, outgoing, to }: Reading): Moment {
  const start = [...from.querySelectorAll('g.craft')]
    .map(part => Object.assign(frame.bounds(part, outgoing), { part }))
    .toSorted((a, b) => b.cx - a.cx)[0]!
  const rules = [...to.querySelectorAll('path.tk-fb-rule-book')].map(el => {
    const { stroke, strokeWidth } = getComputedStyle(el)
    return Object.assign(frame.bounds(el, incoming), { el, stroke, strokeWidth })
  })
  const side = rules.find(item => item.h > item.w)!
  const top = side.y - 30
  const fall = (ms: number): number => top + ((ms - 840) * (side.h + 30)) / 860
  const rule = ruled(layer, rules, side, top)
  const tick = ticked(layer, side, fall)
  const { beacon, ship } = shipped(layer, side.stroke)
  return (ms, next, last) => {
    const lift = clamp(ms / 840) ** 3
    const crown = Math.max(40, side.y - 190)
    const x = bezier(lift, start.cx, lerp(start.cx, side.x, 0.35), side.x, side.x)
    const y = ms < 840 ? bezier(lift, start.cy, crown, crown, top) : fall(ms)
    const bank = -14 * Math.sin(Math.PI * clamp(ms / 840))
    const scale = 1 + 0.9 * Math.sin(Math.PI * clamp(ms / 1796))
    const flash = Math.max(...FLASHES.map(at => Math.exp(-(((ms - at) / 9) ** 2))))
    away(start.part)
    for (const { el } of rules) away(el)
    rule(ms, y)
    tick(ms)
    ship.setAttribute('transform', `translate(${fx(x)} ${fx(y)}) rotate(${fx(bank)}) scale(${scale})`)
    ship.style.opacity = svg.opacityOf(1 - clamp((ms - 1720) / 160))
    beacon.setAttribute('cx', fx(x))
    beacon.setAttribute('cy', fx(y + 14 * scale))
    beacon.style.opacity = svg.opacityOf(ms < 2000 ? flash : 0)
    // Each slide has its own compositing layer through the change, so fading it redraws none of it.
    next.style.willChange = last.style.willChange = ms < 2000 ? 'transform' : ''
    // WebKit draws a layer for the first time, its slowest drawing, once the layer's opacity is above zero.
    next.style.opacity = svg.opacityOf(ms < WARM ? 0.001 : cubicOut((ms - 900) / 800))
    last.style.opacity = svg.opacityOf(1 - frame.move(ms, 100, 800))
  }
}
