/**
 * The Last Drop, Carried. A drop lands in the middle of the thanks,
 * rings carry the letters and the squares away, and the water draws back
 * to leave the name and the address on the dry page.
 */
import { cubicInOut, cubicOut, lerp, node, smoothstep } from '@tidemark/kit/drawing'

import { H, W }                       from '../../stage/schemas.ts'
import { opacityOf }                  from '../../stage/svg.ts'
import { FAR, HIT, carried, front }   from './carried.ts'
import { type Drawing, share, timed } from './clock.ts'

const X     = W / 2
const Y     = H / 2
const BLUE  = 'light-dark(var(--tm-toronto),var(--tm-toronto-pale))'
const WHITE = 'var(--tm-ground-lift)'

/**
 * The name and the address sit under the water. The closing chord sounds
 * as the last ripple opens across the baseline.
 */
function endCard(layer: SVGGElement): (ms: number) => void {
  const card = node('g', { 'text-anchor': 'middle' }, layer)
  const name = node('text', {
    style: 'font-family:var(--tm-font-display);font-size:168px;fill:var(--tm-ink)', x: X, y: 470
  }, card)
  node('tspan', { text: 'Tide' }, name)
  node('tspan', { fill: BLUE, text: 'm' }, name)
  node('tspan', { text: 'ark' }, name)
  node('text', {
    class : 'tk-mono',
    style : 'font-size:30px;letter-spacing:.14em;fill:var(--tm-quiet)',
    text  : 'TIDEMARK.FYI',
    x     : X,
    y     : 560
  }, card)
  const last = node('ellipse', { 'cx': X, 'cy': 486, 'fill': 'none', 'stroke': BLUE }, card)
  last.setAttribute('stroke-width', '2')
  return ms => {
    card.style.opacity = opacityOf(smoothstep(share(ms, 1800, 2200)))
    const t = share(ms, 2900, 3800)
    last.setAttribute('rx', String(20 + 360 * cubicOut(t)))
    last.setAttribute('ry', String(3 + 26 * cubicOut(t)))
    last.style.opacity = opacityOf(smoothstep(t / 0.1) * (1 - t))
  }
}

/**
 * The splash throws twenty-two drops on short arcs. Each streak joins
 * the drop to where it stood 25 milliseconds before.
 */
function splash(layer: SVGGElement): (ms: number) => void {
  const drop  = node('ellipse', { cx: X, fill: BLUE, rx: 9, ry: 15 }, layer)
  const crown = node('g', { 'stroke': WHITE, 'stroke-linecap': 'round', 'stroke-opacity': 0.9 }, layer)
  const spray = Array.from({ length: 22 }, (_, k) => {
    const a  = -Math.PI * (0.06 + 0.88 * k / 21)
    const up = -Math.sin(a)
    const f  = k % 2 ? 0.72 : 1
    return {
      line : node('line', { 'stroke-width': (2 + 3 * up) * f }, crown),
      vx   : 420 * Math.cos(a) * f,
      vy   : -(360 + 520 * up) * f
    }
  })
  return ms => {
    drop.style.display = ms >= HIT ? 'none' : ''
    drop.setAttribute('cy', String(lerp(-40, Y, share(ms, 0, HIT) ** 2)))
    const t = (ms - HIT) / 1000
    const u = Math.max(0, t - 0.025)
    crown.style.display = t >= 0 && t < 0.85 ? '' : 'none'
    if (crown.style.display) return
    crown.style.opacity = opacityOf((1 - t / 0.85) ** 1.5)
    for (const { line, vx, vy } of spray) {
      line.setAttribute('x1', String(X + vx * u))
      line.setAttribute('x2', String(X + vx * t))
      line.setAttribute('y1', String(Y + vy * u + 1100 * u * u))
      line.setAttribute('y2', String(Y + vy * t + 1100 * t * t))
    }
  }
}

/**
 * Two slow waves travel round a ring of radius `r`.
 */
function ring(r: number, ms: number, depth: number): string {
  if (r <= 0.5) return ''
  let d = ''
  for (let i = 0; i < 140; i++) {
    const a = 2 * Math.PI * i / 140
    const w = r + depth * (Math.sin(7 * a + ms / 160) + 0.6 * Math.sin(13 * a - ms / 110))
    d += `${i ? 'L' : 'M'}${(X + w * Math.cos(a)).toFixed(1)} ${(Y + w * Math.sin(a)).toFixed(1)}`
  }
  return d + 'Z'
}

/**
 * The water between the first crest and the drying edge, followed by
 * the three smaller rings at the other notes.
 */
function rings(layer: SVGGElement): (ms: number) => void {
  const sea    = node('g', {}, layer)
  const pool   = node('path', { 'fill': BLUE, 'fill-rule': 'evenodd' }, sea)
  const crest  = node('path', { fill: 'none', stroke: WHITE }, sea)
  const lace   = node('path', { 'fill': 'none', 'stroke': WHITE, 'stroke-dasharray': '2 9' }, sea)
  const little = [800, 1080, 1360].map(at => ({
    at,
    lip  : node('path', { 'fill': 'none', 'stroke': WHITE, 'stroke-width': 2.5 }, sea),
    base : node('path', { 'fill': 'none', 'stroke': 'var(--tm-toronto-deep)', 'stroke-width': 2.5 }, sea)
  }))
  return ms => {
    sea.style.display = ms < HIT || ms >= 3600 ? 'none' : ''
    if (sea.style.display) return
    const edge = ring(front(ms), ms, 10 * (1 - share(ms, 1900, 3600)))
    const dry  = ring(FAR * cubicInOut(share(ms, 2300, 3600)), ms, 7)
    pool.setAttribute('d', edge + dry)
    crest.setAttribute('d', edge)
    crest.setAttribute('stroke-width', String(3 + 11 * (1 - share(ms, HIT, 1900))))
    lace.setAttribute('d', dry)
    for (const { at, lip, base } of little) {
      const u = share(ms, at, at + 1300)
      const r = FAR * cubicOut(u) * 0.92
      const f = smoothstep(u / 0.05) * (1 - u) ** 1.4
      lip.setAttribute('d', ring(r, ms, 4))
      base.setAttribute('d', ring(r - 7, ms, 4))
      lip.style.opacity  = opacityOf(0.7 * f)
      base.style.opacity = opacityOf(0.35 * f)
    }
  }
}

/** The splash begins on the held slide and ends on the dry card. */
function lastDrop(svg: SVGSVGElement): Drawing {
  const layer  = node('g', { 'aria-hidden': true, 'data-cue': 'closing' }, svg)
  const ground = node('rect', { fill: 'var(--tm-page)', height: H, width: W }, layer)
  const sheet  = node('g', {}, layer)
  const card   = endCard(layer)
  const wave   = rings(layer)
  const marks  = node('g', {}, layer)
  const draw   = carried(svg, sheet, marks)
  const drop   = splash(layer)
  return {
    dispose: () => layer.remove(),

    frame(ms) {
      const hidden = ms < HIT ? 'none' : ''
      ground.style.display = hidden
      sheet.style.display  = hidden
      marks.style.display  = hidden
      if (ms >= HIT) draw(ms)
      card(ms)
      wave(ms)
      drop(ms)
    }
  }
}

export const CLOSING_CUE = timed('outroLastDrop', 4400, lastDrop, true)
