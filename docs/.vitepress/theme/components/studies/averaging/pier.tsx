import * as svg       from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import { seaIn }      from '../../../../lib/shared/drawing/drawings.ts'
import { gauge }      from '../../../../lib/shared/drawing/marks.ts'
import type { Scene } from './model.ts'

/**
 * Where the gauge stands across the scene, and so where the passes begin.
 */
export const GAUGE_X = 30

/**
 * The water a scene stands in, a long swell under a short one about the
 * gauge's level, kept low so the dashed level reads as the water the gauge
 * sees.
 */
const seaOf = (level: number) => (x: number): number => level + 1.4 * Math.sin(x / 32) + 0.6 * Math.sin(x / 12 + 1)

/**
 * The sea as `seaIn` washes it and the gauge as `gauge` draws the sensor on
 * its pier reading down through its cone, its gradients scoped to `scope`.
 */
export function gaugeOf({ height, level, width }: Scene, scope: string): VNode {
  const sea   = seaOf(level)
  const water = seaIn([0, 0, width, height], sea, 4)
  // The pier comes in from the scene's left edge, so the mark is drawn mirrored
  // about the sensor and its deck reaches back to the edge.
  const pier  = svg.el('g', { transform: `translate(${2 * GAUGE_X} 0) scale(-1 1)` },
    gauge({ deck: 46, post: false, reach: GAUGE_X, water: sea(GAUGE_X), x: GAUGE_X }))
  return <g innerHTML={svg.scoped([...water, pier].join(''), scope)} />
}
