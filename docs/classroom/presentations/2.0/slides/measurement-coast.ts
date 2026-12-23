/**
 * What slide 3's window from above looks down on: the sea and shore, the pier
 * and its gauge, the survey's mark, and SWOT's swaths.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { seeded } from '../../stage/random.ts'
import * as cues from './measurement-cues.ts'
import { SAID } from './measurement-said.ts'

/**
 * The shore the window looks down on, and the island off it, as paths.
 */
export const SHORE =
  'M-2400 -1200L-90 -1200C-70 -900 -160 -760 -110 -600C-70 -470 -150 -330 -90 -220' +
  'C-60 -150 -60 -80 -48 -50L-48 50C-70 130 -200 170 -230 260C-260 360 -160 460 -200 600' +
  'C-230 760 -120 900 -150 1200L-2400 1200Z'
export const ISLAND = 'M220 -420C280 -470 380 -450 400 -390C420 -330 330 -300 270 -320C210 -340 180 -380 220 -420Z'

/**
 * The sea's crests, thin and thick, and the flecks on it, drawn into `slide`.
 */
export function waves(sc: Scene, slide: Element): void {
  const random = seeded(745_143)
  let thin = ''
  let thick = ''
  for (let n = -26; n <= 26; n++) {
    let d = ''
    for (let v = -1300; v <= 1300; v += 26) {
      const x = n * 64 + 7 * Math.sin(v / 55 + n * 1.7) + 3 * Math.sin(v / 19 + n)
      d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${v}`
    }
    if (n % 3) thin += d
    else thick += d
  }
  sc.el('path', { class: 'tk-crest', d: thin }, slide)
  sc.el('path', { class: 'tk-crest tk-crest-thick', d: thick }, slide)
  let flecks = ''
  for (let i = 0; i < 70; i++) {
    const [x, y] = [-1200 + random() * 2400, -1200 + random() * 2400]
    flecks += `M${x.toFixed(0)} ${y.toFixed(0)}v${(6 + random() * 8).toFixed(0)}`
  }
  sc.el('path', { class: 'tk-fleck', d: flecks }, slide)
}

/**
 * SWOT's two swaths with their pixel grid and nadir line, revealed along the
 * satellite's track by a clip whose width the pass moves, and the pixel over
 * the gauge, which lights as the pass crosses and swells as the equation
 * closes.
 */
export function swaths(sc: Scene, world: Element): SVGElement {
  const group = sc.g({ transform: 'rotate(-12)' }, world)
  const revealId = sc.id('reveal')
  const reveal = sc.el(
    'rect',
    { height: 1000, width: 0, x: -1700, y: -500 },
    sc.el('clipPath', { id: revealId }, sc.defs)
  )
  const swept = sc.g({ 'clip-path': `url(#${revealId})` }, group)
  let cells = ''
  for (const [y0, y1] of [
    [-380, -140],
    [-100, 140]
  ] as const) {
    sc.el('rect', { class: 'tk-swath', height: y1 - y0, width: 3400, x: -1700, y: y0 }, swept)
    for (let x = -1700; x <= 1700; x += 40) cells += `M${x + 20} ${y0}V${y1}`
    for (let y = y0; y <= y1; y += 40) cells += `M-1700 ${y}H1700`
  }
  sc.el('path', { class: 'tk-cells', d: cells }, swept)
  sc.el('path', { class: 'tk-nadir', d: 'M-1700 -120H1700' }, swept)
  const square = sc.el('rect', { class: 'tk-pixel', height: 40, width: 40, x: -20, y: -20 }, group)
  const pixel = cues.centered(square)
  const lit = cues.spring(0.35, 0.7)
  const crossed = cues.into(3, SAID.crosses)
  const equaled = cues.into(3, SAID.equals + 0.7)
  sc.tick(s => {
    const t = cues.since(s, 3)
    const q = lit(t - crossed)
    pixel.style.opacity = clamp(q).toFixed(3)
    const swell = 1 + 0.35 * cues.hop(0.7)(t - equaled)
    pixel.style.transform = `scale(${(lerp(1.8, 1, q) * swell).toFixed(3)})`
  })
  return reveal
}

/**
 * The pier and its gauge from above, with the gauge's pings.
 */
export function jetty(sc: Scene, world: Element): SVGElement[] {
  sc.el('rect', { class: 'tk-planks', height: 88, rx: 1, width: 34, x: -48, y: -44 }, world)
  let planks = ''
  for (let y = -40; y <= 40; y += 5) planks += `M-48 ${y}H-14`
  sc.el('path', { class: 'tk-seams', d: planks }, world)
  for (const [cx, cy] of [
    [-14, -40],
    [-14, 40],
    [-48, -40],
    [-48, 40]
  ] as const)
    sc.el('circle', { class: 'tk-post', cx, cy, r: 3 }, world)
  sc.el('rect', { class: 'tk-ink-fill', height: 2.6, width: 12, x: -14, y: -1.3 }, world)
  return [0, 1, 2].map(() => sc.el('circle', { class: 'tk-win-ping', r: 0 }, world))
}

/**
 * The survey's mark, closing in on the gauge as the survey is named.
 */
export function survey(sc: Scene, world: Element): void {
  const mark = sc.el('circle', { class: 'tk-win-mark', r: 11 }, world)
  cues.pop(sc, 1, cues.into(1, SAID.survey - 0.1), mark, 2.6, cues.spring(0.3, 0.9))
}
