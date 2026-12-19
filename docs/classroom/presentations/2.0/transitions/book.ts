/**
 * The pass rules the laboratory's level book. On the last entry the ring
 * beside Stonington turns into the rim of the globe.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'

import { craft }              from '../../stage/site.ts'
import * as svg               from '../../stage/svg.ts'
import { bezier }             from '../../transition/geometry.ts'
import { away, type Reading } from '../../transition/take.ts'
import type { Moment }        from '../../transition/transition.ts'
import { fx }                 from '../slides/motion.ts'
import * as frame             from './frame.ts'

const BEACONS = [1154, 1284, 1414, 1546]
const FACES   = [80, 442, 822, 1202]
const PULSES  = [137, 278, 486, 524, 582, 726, 860, 968, 1018, 1066, 1092, 1240, 1498, 1529, 1583, 1638, 1675]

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
  return end - 1 + (3 - 2 * t) * t ** 2 + (x + y) * h / 380
}

/**
 * The opening in the page follows the coin, including the instant the coin
 * stands on edge. The radii and center scale with the frame.
 */
export function coins({ from, incoming, layer, outgoing, to }: Reading): Moment {
  const coin  = [...from.querySelectorAll('circle.tk-gauge-target')].at(-1)!
  const start = frame.bounds(coin, outgoing)
  const end   = frame.bounds(to.querySelector('.tk-dt-disc')!, incoming)
  const ring  = node('ellipse', { fill: 'none', stroke: frame.BLUE }, layer)
  const r0    = start.w / 2
  return (ms, next, last) => {
    const f     = frame.move(ms, 80, 1440)
    const x     = lerp(start.cx, end.cx, f)
    const y     = lerp(start.cy, end.cy, f) - 220 * Math.sin(Math.PI * f)
    const ry    = r0 * (end.w / 2 / r0) ** f
    const rx    = Math.max(0.5, ry * Math.abs(Math.cos(Math.PI * turns(ms))))
    const face  = Math.max(...FACES.map(at => Math.exp(-(((ms - at) / 25) ** 2))))
    const pulse = Math.max(...PULSES.map(at => Math.exp(-(((ms - at) / 9) ** 2))))
    const radii = `${svg.across(rx)} ${svg.down(ry)}`
    away(coin)
    ring.setAttribute('cx', fx(x))
    ring.setAttribute('cy', fx(y))
    ring.setAttribute('rx', fx(rx))
    ring.setAttribute('ry', fx(ry))
    ring.style.strokeWidth = `${fx(3 + 1.5 * face)}px`
    ring.style.opacity     = svg.opacityOf((0.75 + 0.25 * Math.max(face, pulse)) * clamp((2000 - ms) / 120))
    next.style.clipPath    = ms < 1480 ? `ellipse(${radii} at ${frame.origin(x, y)})` : ''
    last.style.opacity     = svg.opacityOf(1 - frame.move(ms, 80, 980))
  }
}

/**
 * The double rule runs out from the crossing on the first beacon. Four
 * shorter ticks mark the craft's descent to the foot of the column.
 */
export function page({ from, incoming, layer, outgoing, to }: Reading): Moment {
  const start = [...from.querySelectorAll('g.craft')]
    .map(part => Object.assign(frame.bounds(part, outgoing), { part }))
    .toSorted((a, b) => b.cx - a.cx)[0]!
  const rules = [...to.querySelectorAll('path.tk-fb-rule-book')]
    .map(el => Object.assign(frame.bounds(el, incoming), { el }))
  const side  = rules.find(item => item.h > item.w)!
  const track = node('path', { fill: 'none', stroke: frame.INK, 'stroke-width': 2 }, layer)
  const ship  = craft(layer, 0.5)
  const top   = side.y - 30
  const fall  = (ms: number): number => top + (ms - 840) * (side.h + 30) / 860
  return (ms, next, last) => {
    const lift   = clamp(ms / 840) ** 3
    const x      = bezier(lift, start.cx, lerp(start.cx, side.x, 0.35), side.x, side.x)
    const y      = ms < 840 ? bezier(lift, start.cy, 40, 40, top) : fall(ms)
    const bank   = -14 * Math.sin(Math.PI * clamp(ms / 840))
    const scale  = 1 + 0.9 * Math.sin(Math.PI * clamp(ms / 1796))
    const length = frame.move(ms, 880, 1024)
    let d = `M${side.x} ${side.y}V${fx(Math.max(side.y, Math.min(y, side.y + side.h)))}`
    away(start.part)
    for (const rule of rules) {
      away(rule.el)
      if (rule === side) continue
      d += `M${fx(lerp(side.x, rule.x, length))} ${rule.y}h${fx(rule.w * length)}`
    }
    for (const at of BEACONS) {
      const w = 12 * frame.move(ms, at, at + 20) * (1 - frame.move(ms, at + 40, at + 150))
      d += `M${fx(side.x - w)} ${fx(fall(at))}h${fx(w * 2)}`
    }
    track.setAttribute('d', d)
    ship.setAttribute('transform', `translate(${fx(x)} ${fx(y)}) rotate(${fx(bank)}) scale(${scale})`)
    ship.style.opacity = svg.opacityOf(1 - frame.move(ms, 1640, 1796))
    next.style.opacity = svg.opacityOf(frame.move(ms, 540, 1320))
    last.style.opacity = svg.opacityOf(1 - frame.move(ms, 80, 820))
  }
}
