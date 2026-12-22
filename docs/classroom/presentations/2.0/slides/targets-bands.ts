/**
 * Slide 9's two bands, the offset's within 5 cm either side of zero and the
 * spread's within 5 cm of none, with the square they share, which frames the
 * targets holding both.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { alpha, drawn, fx, show } from './motion.ts'
import { glide, lift } from './targets-motion.ts'
import { run } from './timeline.ts'
import { PLOT, type View, view } from './targets-data.ts'
import { SAID } from './targets-said.ts'

/**
 * The two bands' names, which stand where the first view sets them and fade as
 * it widens.
 */
function labels(sc: Scene, parent: Element) {
  const first = view(0)
  const labV = sc.g({}, parent)
  const labH = sc.g({}, parent)
  const textV = sc.g({ opacity: 0 }, labV)
  const textH = sc.g({ opacity: 0 }, labH)
  const cls = 'tk-label tk-halo tk-is-toronto'
  sc.text(first.sx(0), PLOT.top - 14, 'OFFSET WITHIN 5 CM', cls, { 'text-anchor': 'middle' }, textV)
  for (const [j, words] of ['SPREAD', 'WITHIN 5 CM'].entries())
    sc.text(PLOT.left + 14, first.sy(5) + 32 + j * 28, words, cls, {}, textH)
  return (now: number, z: number): void => {
    const fade = fx(clamp(1 - z * 4))
    lift(textV, now - SAID.ten, 8)
    labV.setAttribute('opacity', fade)
    lift(textH, now - SAID.eight, 8)
    labH.setAttribute('opacity', fade)
  }
}

/**
 * The bands, their edges and labels, and the shared square, with a painter
 * placing them at `now` on the view `v` widened by `z`.
 */
export function bands(sc: Scene, parent: Element) {
  const across = sc.el('rect', { class: 'tk-tg-band', opacity: 0, y: PLOT.top, height: PLOT.base - PLOT.top }, parent)
  const edgeV = sc.el('path', { class: 'tk-tg-edge', opacity: 0 }, parent)
  const upward = sc.el('rect', { class: 'tk-tg-band', opacity: 0, x: PLOT.left, width: PLOT.right - PLOT.left }, parent)
  const edgeH = sc.el('path', { class: 'tk-tg-edge', opacity: 0 }, parent)
  const paintLabels = labels(sc, parent)
  const fill = sc.el('rect', { class: 'tk-tg-square', opacity: 0, rx: 4 }, parent)
  const pen = sc.el('rect', { class: 'tk-tg-pen', opacity: 0, pathLength: 1, rx: 4 }, parent)
  return {
    paint(now: number, v: View, z: number): void {
      const x = v.sx(-5)
      const w = 10 * v.kx
      const y = v.sy(5)
      const h = 5 * v.ky
      const p = run(now, SAID.ten - 0.3, 0.8)
      const q = run(now, SAID.eight - 0.4, 0.8)
      across.setAttribute('x', fx(x + (w * (1 - p)) / 2))
      across.setAttribute('width', fx(w * p))
      show(across, p)
      edgeV.setAttribute(
        'd',
        `M${fx(x + (w * (1 - p)) / 2)} ${PLOT.top}V${PLOT.base}M${fx(x + (w * (1 + p)) / 2)} ${PLOT.top}V${PLOT.base}`
      )
      alpha(edgeV, p)
      edgeV.setAttribute('stroke-width', (2 * p).toFixed(2))
      upward.setAttribute('y', fx(y + h * (1 - q)))
      upward.setAttribute('height', fx(h * q))
      show(upward, q)
      edgeH.setAttribute('d', `M${PLOT.left} ${fx(y)}H${PLOT.right}`)
      alpha(edgeH, q)
      edgeH.setAttribute('stroke-width', (2 * q).toFixed(2))
      paintLabels(now, z)
      for (const part of [fill, pen]) {
        for (const [name, value] of [
          ['x', x],
          ['y', y],
          ['width', w],
          ['height', h]
        ] as const)
          part.setAttribute(name, fx(value))
      }
      show(fill, run(now, SAID.spread, 0.5, glide))
      drawn(pen, run(now, SAID.spread, 0.9, glide))
    }
  }
}
