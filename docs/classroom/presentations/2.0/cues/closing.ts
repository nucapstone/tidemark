/**
 * The Last Drop, Carried. A drop lands in the middle of the thanks,
 * rings carry the letters and the squares away, and the water draws back
 * to leave the name and the address on the dry page.
 */
import { cubicInOut, cubicOut, lerp, node, smoothstep } from '@tidemark/kit/drawing'

import { H, W } from '../../stage/schemas.ts'
import { opacityOf, uid } from '../../stage/svg.ts'
import { FAR, HIT, carried, front } from './carried.ts'
import { type Drawing, share, timed } from './clock.ts'

const X = W / 2
const Y = H / 2
const BLUE = 'light-dark(var(--tm-toronto),var(--tm-toronto-pale))'
const WHITE = 'var(--tm-ground-lift)'
/**
 * The water thins and pales from the impact out to the far corners, letting
 * the end card show through it before it draws back.
 */
const DEPTH = [
  [0, 'var(--tm-toronto)', 'var(--tm-toronto-deep)', 0.95],
  [0.55, 'var(--tm-toronto-mid)', 'var(--tm-toronto-deep)', 0.9],
  [1, 'var(--tm-toronto-pale)', 'var(--tm-toronto)', 0.86]
] as const
const SURF = 'color-mix(in srgb,var(--tm-toronto-pale) 52%,white)'
const SPUME = 'color-mix(in srgb,var(--tm-toronto-pale) 26%,white)'

/**
 * The name and the address sit under the water. The closing chord sounds
 * as the last ripple opens across the baseline.
 */
function endCard(layer: SVGGElement): (ms: number) => void {
  const card = node('g', { 'text-anchor': 'middle' }, layer)
  const name = node(
    'text',
    {
      style: 'font-family:var(--tm-font-display);font-size:168px;fill:var(--tm-ink)',
      x: X,
      y: 470
    },
    card
  )
  node('tspan', { text: 'Tide' }, name)
  node('tspan', { fill: 'light-dark(var(--tm-toronto),var(--tm-toronto-mid))', text: 'm' }, name)
  node('tspan', { text: 'ark' }, name)
  node(
    'text',
    {
      class: 'tk-mono',
      style: 'font-size:30px;letter-spacing:.14em;fill:var(--tm-quiet)',
      text: 'TIDEMARK.FYI',
      x: X,
      y: 560
    },
    card
  )
  const last = node('ellipse', { cx: X, cy: 486, fill: 'none', stroke: BLUE }, card)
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
  const drop = node('ellipse', { cx: X, fill: BLUE, rx: 9, ry: 15 }, layer)
  const crown = node(
    'g',
    { style: `stroke:light-dark(${WHITE},${SPUME})`, 'stroke-linecap': 'round', 'stroke-opacity': 0.9 },
    layer
  )
  const spray = Array.from({ length: 22 }, (_, k) => {
    const a = -Math.PI * (0.06 + (0.88 * k) / 21)
    const up = -Math.sin(a)
    const f = k % 2 ? 0.72 : 1
    return {
      line: node('line', {}, crown),
      width: (2 + 3 * up) * f,
      vx: 420 * Math.cos(a) * f,
      vy: -(360 + 520 * up) * f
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
    for (const { line, vx, vy, width } of spray) {
      line.setAttribute('stroke-width', String(width * (1 - (0.5 * t) / 0.85)))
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
    const a = (2 * Math.PI * i) / 140
    const w = r + depth * (Math.sin(7 * a + ms / 160) + 0.6 * Math.sin(13 * a - ms / 110))
    d += `${i ? 'L' : 'M'}${(X + w * Math.cos(a)).toFixed(1)} ${(Y + w * Math.sin(a)).toFixed(1)}`
  }
  return d + 'Z'
}

/**
 * The radial wash the water is filled with.
 */
function wash(sea: SVGGElement): string {
  const id = uid('tk-drop-water')
  const gradient = node('radialGradient', { cx: X, cy: Y, gradientUnits: 'userSpaceOnUse', id, r: FAR }, sea)
  for (const [offset, light, dark, alpha] of DEPTH) {
    const style = `stop-color:light-dark(${light},${dark});stop-opacity:${alpha}`
    node('stop', { offset, style }, gradient)
  }
  return `url(#${id})`
}

/**
 * The water between the first crest and the drying edge, followed by
 * the three smaller rings at the other notes.
 */
function rings(layer: SVGGElement): (ms: number) => void {
  const sea = node('g', { 'data-water': '' }, layer)
  const pool = node('path', { fill: wash(sea), 'fill-rule': 'evenodd' }, sea)
  const line = (stroke: string, parent: Element = sea, style = '') =>
    node('path', { fill: 'none', style: `stroke:${stroke};stroke-linejoin:round;${style}` }, parent)
  const foam = line(`light-dark(${WHITE},${SURF})`, sea, 'stroke-opacity:.26')
  const crest = line(`light-dark(${WHITE},${SPUME})`, sea, 'stroke-linecap:round')
  const lace = line(
    'light-dark(var(--tm-ground),var(--tm-toronto-pale))',
    sea,
    'stroke-width:3;stroke-dasharray:2 9;stroke-linecap:round'
  )
  const little = [800, 1080, 1360].map(at => ({
    at,
    base: line('light-dark(var(--tm-toronto-deep),var(--tm-toronto-night))', sea, 'stroke-width:2.5'),
    lip: line(`light-dark(${WHITE},${SURF})`, sea, 'stroke-width:2.5')
  }))
  return ms => {
    sea.style.display = ms < HIT || ms >= 3600 ? 'none' : ''
    if (sea.style.display) return
    const r = front(ms)
    const edge = ring(r, ms, 10 * (1 - share(ms, 1900, 3600)))
    const dry = ring(FAR * cubicInOut(share(ms, 2300, 3600)), ms, 7)
    const running = 1 - share(ms, HIT, 1900)
    pool.setAttribute('d', edge + dry)
    crest.setAttribute('d', r < FAR - 1 ? edge : '')
    crest.setAttribute('stroke-width', String(3 + 11 * running))
    foam.setAttribute('d', r < FAR - 1 ? edge : '')
    foam.setAttribute('stroke-width', String(8 + 20 * running))
    lace.setAttribute('d', dry)
    lace.style.opacity = opacityOf(smoothstep(share(ms, 2300, 2550)) * (1 - smoothstep(share(ms, 3200, 3600))))
    for (const { at, base, lip } of little) {
      const u = share(ms, at, at + 1300)
      const reach = FAR * cubicOut(u) * 0.92
      const f = smoothstep(u / 0.05) * (1 - u) ** 1.4
      lip.setAttribute('d', ring(reach, ms, 4))
      base.setAttribute('d', ring(reach - 7, ms, 4))
      lip.style.opacity = opacityOf(0.7 * f)
      base.style.opacity = opacityOf(0.35 * f)
    }
  }
}

/** The splash begins on the held slide and ends on the dry card. */
function lastDrop(svg: SVGSVGElement): Drawing {
  const layer = node('g', { 'aria-hidden': true, 'data-cue': 'closing' }, svg)
  const ground = node('rect', { fill: 'var(--tm-page)', height: H, width: W }, layer)
  const sheet = node('g', {}, layer)
  const card = endCard(layer)
  const wave = rings(layer)
  const marks = node('g', {}, layer)
  const draw = carried(svg, sheet, marks)
  const drop = splash(layer)
  return {
    dispose: () => layer.remove(),

    frame(ms) {
      const hidden = ms < HIT ? 'none' : ''
      ground.style.display = hidden
      sheet.style.display = hidden
      marks.style.display = hidden
      if (ms >= HIT) draw(ms)
      card(ms)
      wave(ms)
      drop(ms)
    }
  }
}

export const CLOSING_CUE = timed('outroLastDrop', 4400, lastDrop, true)
