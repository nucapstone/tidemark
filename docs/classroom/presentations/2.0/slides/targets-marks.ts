/**
 * Slide 9's mark for a target, which a chart and a map draw alike: the
 * catalog's ring in the region's shape with a touch of the region's hue inside
 * it, a wash once the offset is within 5 cm, a disc once the spread is too,
 * and the dashed miss otherwise.
 */
import { lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { fx, keyed } from './motion.ts'

type Kind = 0 | 1 | 2

/**
 * A region's shape about the origin at the size of a circle of radius `r`: a
 * circle, a rounded square, or a diamond.
 */
function shape(
  sc: Scene,
  kind: Kind,
  r: number,
  cls: string,
  parent: Element,
  attributes: Record<string, string | number> = {}
): SVGElement {
  if (kind === 1) {
    return sc.el(
      'rect',
      {
        class: cls,
        height: fx(1.8 * r),
        rx: fx(0.3 * r),
        width: fx(1.8 * r),
        x: fx(-0.9 * r),
        y: fx(-0.9 * r),
        ...attributes
      },
      parent
    )
  }
  if (kind === 2) {
    const d = fx(1.25 * r)
    return sc.el(
      'path',
      { class: cls, d: `M0 -${d}L${d} 0L0 ${d}L-${d} 0Z`, 'stroke-linejoin': 'round', ...attributes },
      parent
    )
  }
  return sc.el('circle', { class: cls, cx: 0, cy: 0, r, ...attributes }, parent)
}

/**
 * The region's contour just inside the ring, in its hue, at a mark `r` across.
 */
function touch(sc: Scene, kind: Kind, r: number, parent: Element, hue: string): SVGElement {
  const big = r >= 9
  return shape(sc, kind, r - (big ? 3.2 : 2.4), 'tk-tg-touch', parent, {
    style: `--hue:var(${hue})`,
    'stroke-width': big ? 1.8 : 1.3
  })
}

/**
 * How far each layer of a mark has come, in progress from nothing to its full
 * size, and a pulse on the whole mark.
 */
export interface Layers {
  disc: number
  miss: number
  pulse: number
  wash: number
}

/**
 * A layer of a mark brought in to progress `p`, standing at `size` of its own.
 */
function layer(part: SVGElement, p: number, size: number): void {
  part.setAttribute('opacity', fx(Math.min(1, p * 3)))
  part.setAttribute('transform', `scale(${size.toFixed(3)})`)
}

/**
 * A mark `r` across in `parent`, and the painter of its layers.
 */
export function mark(sc: Scene, parent: Element, r: number, kind: Kind, hue: string) {
  const group = sc.g({}, parent)
  const disc = shape(sc, kind, r + 6, 'tk-tg-disc', group)
  const wash = shape(sc, kind, r + 6, 'tk-tg-wash', group)
  const miss = shape(sc, kind, r + 5, 'tk-tg-miss', group)
  shape(sc, kind, r, 'tk-tg-ring', group, { 'stroke-width': 3 })
  touch(sc, kind, r, group, hue)
  return {
    group,
    paint({ disc: d, miss: m, pulse, wash: w }: Layers): void {
      layer(disc, d, keyed([0.4, 1.15, 1], d))
      layer(wash, w, w)
      layer(miss, m, lerp(1.7, 1, m))
      group.setAttribute('transform', `scale(${pulse.toFixed(3)})`)
    }
  }
}

/**
 * A region's sample of its shape for the key, `r` across.
 */
export function sample(sc: Scene, kind: Kind, r: number, parent: Element, hue: string): void {
  shape(sc, kind, r, 'tk-tg-ring', parent, { 'stroke-width': 2.4 })
  touch(sc, kind, r, parent, hue)
}
