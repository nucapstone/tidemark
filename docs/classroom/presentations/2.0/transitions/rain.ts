/**
 * The 167 Bar Harbor passes leave their columns in four breaths. The same
 * observations fall as rain into the opening swarm. On the next handoff
 * every visible anchor pass streams to a mark on the first chart scale.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'

import { opacityOf }          from '../../stage/svg.ts'
import { away, type Reading } from '../../transition/take.ts'
import type { Moment }        from '../../transition/transition.ts'
import { fx }                 from '../slides/motion.ts'
import { TARGETS, view }      from '../slides/targets-data.ts'
import { RADIUS }             from '../slides/yardstick-data.ts'
import * as frame             from './frame.ts'

const NOTES = [742, 892, 1042, 1192]
const RUN   = [725, 890, 1015, 1125, 1220, 1305, 1380, 1455, 1525, 1595, 1650, 1710, 1770, 1820, 1875]

/**
 * The horizontal drift of a rising dot, fixed across seeks.
 */
const drift = (k: number): number => {
  const h = Math.sin(k * 91.7 + 3.1) * 43758.5453
  return h - Math.floor(h)
}

/**
 * The top dots leave first. Every drop ends on its own point on the new
 * horizontal axis before the slide's running count takes over.
 */
export function rain({ from, incoming, layer, outgoing, to }: Reading): Moment {
  const vapor = [...from.querySelectorAll('circle.tk-rs-dot:not(.tk-rs-left)')]
    .map(el => Object.assign(frame.bounds(el, outgoing), { el }))
    .toSorted((a, b) => a.cy - b.cy)
  const drops = [...to.querySelectorAll('circle.tk-ys-fill[cx]')]
    .filter(el => Number(el.getAttribute('r')) === RADIUS)
  const draw  = vapor.map(({ cx, cy, el, w }, i) => {
    const end  = frame.bounds(drops[i]!, incoming)
    const note = NOTES[Math.floor(i * NOTES.length / vapor.length)]!
    const off  = note - 600 * 0.897
    const hit  = 1100 + 450 * i / vapor.length
    const dx   = 32 * (drift(i) - 0.5)
    const ball = node('circle', { fill: frame.BLUE }, layer)
    return (ms: number): void => {
      const lift = frame.move(ms, off, off + 600)
      const fall = frame.move(ms, hit - 420, hit)
      away(el)
      if (ms < hit - 420) {
        frame.dot(ball, cx + dx * lift, cy - 150 * lift, w / 2 * (1 - 0.65 * lift))
        ball.style.opacity = opacityOf(frame.move(ms, 121, 421) * (1 - lift))
      } else {
        frame.dot(ball, end.cx, lerp(236, end.cy, fall), end.w / 2)
        ball.style.opacity = opacityOf(Math.min(fall * 4, 1 - frame.move(ms, 1550, 1600)))
      }
    }
  })
  return (ms, next, last) => {
    last.style.opacity = opacityOf(1 - frame.move(ms, 121, 820))
    next.style.opacity = opacityOf(frame.move(ms, 800, 1540))
    for (const paint of draw) paint(ms)
  }
}

/**
 * The chart drops its marks from the top down. Assign each the same note on
 * the run, then sort across the page to keep flights from crossing.
 */
export function stream({ from, layer, outgoing }: Reading): Moment {
  const first = view(0)
  const marks = TARGETS
    .filter(target => !target.far)
    .map(target => ({ x: first.sx(target.off), y: first.sy(target.mad) }))
    .toSorted((a, b) => a.y - b.y || a.x - b.x)
  const sites = marks
    .map(({ x, y }, i) => ({
      at: RUN[Math.round(i * (RUN.length - 1) / (marks.length - 1))]!,
      mark: node('circle', { cx: fx(x), cy: fx(y), fill: frame.PAPER, stroke: frame.APRICOT }, layer),
      x,
      y
    }))
    .toSorted((a, b) => a.x - b.x)
  const dots = [...from.querySelectorAll('circle.tk-ys-fill')]
    .filter(el => Number(el.getAttribute('opacity')) > 0)
    .map(el => Object.assign(frame.bounds(el, outgoing), { el }))
    .filter(d => d.w > 0 && d.cx >= 386 && d.cx <= 1512)
    .toSorted((a, b) => a.cx - b.cx)
  const draw = dots.map(({ cx, cy, el, w }, k) => {
    const end    = sites[Math.floor(k * sites.length / dots.length)]!
    const at     = end.at - 400 - 170 * drift(k)
    const mark   = node('circle', { fill: getComputedStyle(el).fill }, layer)
    const height = 30 + drift(k + 1) * 60
    return (ms: number): void => {
      const f = frame.move(ms, at, end.at)
      const y = lerp(cy, end.y, f) - Math.sin(Math.PI * f) * height
      frame.dot(mark, lerp(cx, end.x, f), y, w / 2)
      mark.style.opacity = opacityOf(1 - f ** 4)
      away(el)
    }
  })
  return (ms, next, last) => {
    last.style.opacity = opacityOf(1 - frame.move(ms, 250, 725))
    next.style.opacity = opacityOf(frame.move(ms, 890, 2065))
    for (const paint of draw) paint(ms)
    for (const { at, mark } of sites) {
      const growth = frame.move(ms, at - 170, at + 130)
      const pulse  = Math.sin(Math.PI * clamp((ms - 1900) / 330))
      mark.setAttribute('r', fx(9 * growth * (1 + pulse * 0.3)))
      mark.setAttribute('stroke-width', '3')
      mark.style.opacity = opacityOf(growth * (1 - frame.move(ms, 2210, 2400)))
    }
  }
}
