/**
 * Slide 8's coast: Maine's shore on a sea wash with the five anchors marked
 * and named in their hues, which steps back as the passes leave their anchors,
 * after which each mark and name glides from its place on the coast to its row
 * in the key column.
 */
import { lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import * as site from '../../stage/site.ts'
import { quadInOut, quadOut, sprung, through } from './eased.ts'
import { fx, show } from './motion.ts'
import { EASE, run } from './timeline.ts'
import { ANCHORS, LANES } from './yardstick-data.ts'
import { RECORDING, SAID, takeAt } from './yardstick-said.ts'

/**
 * The seconds the first anchor's passes set out: after the offset is named,
 * and as late as lets the last land when the second beat opens.
 */
export const LAUNCH = Math.max(SAID.offset + 0.6, takeAt(RECORDING.starts[1]!) - 3.9)

/**
 * The key column's left edge and the baseline its names stand on, and each
 * name's offset from its mark on the coast, clear of the mark's ring.
 */
export const KEY = { name: 10, x: 94 } as const
/**
 * The whole coast's frame on the stage: a Mercator of the two corners at 0.62
 * of a 1600 by 900 view of longitudes -71.1 to -66.5 about latitude 44.
 */
const FRAME = { height: 558, width: 992, x: 125, y: 217 } as const
const CORNERS = [
  { latitude: 44.9257, longitude: -71.1 },
  { latitude: 43.0643, longitude: -66.5 }
] as const
const NAME_AT: Record<string, readonly [number, number]> = {
  Bar: [24, 32],
  Cutler: [24, 34],
  Eastport: [24, 12],
  Portland: [26, 9],
  Seavey: [26, 9]
}

/**
 * The shore on the site's plate inside `box` with its edges feathered out by
 * `blur`, over the sea's wash.
 */
export function feathered(sc: Scene, box: readonly [number, number, number, number], blur: number) {
  const ch = site.plate(sc, [...box], 26)
  const id = sc.id('feather')
  const [x, y, width, height] = box
  ch.defs.insertAdjacentHTML(
    'beforeend',
    `<filter id="${id}f" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${blur}"/></filter><mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="900"><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#fff" filter="url(#${id}f)"/></mask>`
  )
  ch.group.setAttribute('mask', `url(#${id}m)`)
  ch.group.classList.add('tk-ys-coast')
  return ch
}

/**
 * The whole coast, land on the page over a quiet sea, with every edge of the
 * frame feathered, and where a gauge stands on it.
 */
function mainland(sc: Scene) {
  const fit = site.fitOf([0, 0, FRAME.width, FRAME.height], CORNERS, 0)
  const id = sc.id('mainland')
  sc.defs.insertAdjacentHTML(
    'beforeend',
    `<filter id="${id}f" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="22"/></filter><mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="900"><rect x="96" y="176" width="1010" height="660" fill="#fff" filter="url(#${id}f)"/></mask>`
  )
  const group = sc.g({ class: 'tk-ys-coast', mask: `url(#${id}m)` })
  sc.el('rect', { class: 'tk-ys-main', height: 730, width: 1080, x: 60, y: 140 }, group)
  sc.el('path', { class: 'tk-ys-shore', d: fit.shore, transform: `translate(${FRAME.x} ${FRAME.y})` }, group)
  return {
    at: (place: Parameters<typeof fit.at>[0]): [number, number] => {
      const [x, y] = fit.at(place)
      return [FRAME.x + x, FRAME.y + y]
    },
    group
  }
}

/**
 * One anchor's mark on the coast: its ring, its dot, and its name.
 */
function head(sc: Scene, ch: ReturnType<typeof mainland>, parent: Element, index: number) {
  const anchor = ANCHORS[index]!
  const at = ch.at(anchor.gauge)
  const group = sc.g({ style: anchor.hue }, parent)
  const ring = sc.el('circle', { class: 'tk-ys-ring', cx: 0, cy: 0, opacity: 0, r: 15 }, group)
  const mark = sc.el('circle', { class: 'tk-ys-fill', cx: 0, cy: 0, opacity: 0, r: 8 }, group)
  const [dx, dy] = NAME_AT[anchor.short.split(' ')[0]!]!
  const name = sc.text(dx, dy, anchor.short, 'tk-ys-place tk-halo', { opacity: 0 }, group)
  return { at, dx, dy, group, index, mark, name, ring }
}

/**
 * The coast with its anchors, and a painter of both at `now` for the passes
 * leaving the bridge at `out`.
 */
export function coast(sc: Scene, out: number) {
  const ch = mainland(sc)
  const heads = ANCHORS.map((_, index) => head(sc, ch, sc.svg, index))
  const bar = heads[2]!
  return {
    at: bar.at,
    origins: heads.map(one => one.at),
    paint(now: number): void {
      const sea = run(now, out + 0.15, 1.1, quadInOut) * (1 - run(now, LAUNCH + 0.4, 1, quadInOut))
      show(ch.group, sea)
      const back = run(now, LAUNCH - 0.3, 0.45, quadOut)
      const second = takeAt(RECORDING.starts[1]!)
      heads.forEach(({ at, dx, dy, group, index, mark, name, ring }) => {
        const glide = EASE.inOut(run(now, second - 0.3 + index * 0.07, 1.1, EASE.line))
        group.setAttribute(
          'transform',
          `translate(${fx(lerp(at[0], KEY.x, glide))} ${fx(lerp(at[1], LANES[index]!, glide))})`
        )
        name.setAttribute('x', fx(lerp(dx, 22, glide)))
        name.setAttribute('y', fx(lerp(dy, KEY.name, glide)))
        const named = Math.max(
          run(now, SAID.anchors + 0.15 + index * 0.14, 0.6, quadOut) * (1 - back),
          run(now, second + 0.65 + index * 0.07, 0.5, quadOut)
        )
        name.setAttribute('opacity', fx(named))
        const pop =
          index === 2
            ? run(now, SAID.anchors - 0.42, 0.5, EASE.inOut)
            : sprung(now, SAID.anchors + index * 0.14, 0.35, 0.6)
        mark.setAttribute('transform', `scale(${(0.2 + 0.8 * pop).toFixed(3)})`)
        show(mark, pop)
        const stamp = SAID.established + index * 0.09
        ring.setAttribute('transform', `scale(${(1.8 - 0.8 * run(now, stamp, 0.9)).toFixed(3)})`)
        ring.setAttribute('opacity', fx(through(now, stamp, 0.9, [0, 1, 0.55], EASE.out) * (1 - back)))
      })
    }
  }
}
