import * as svg from '@tidemark/kit/drawing'

import * as marks     from '../../drawing/marks.ts'
import { of }         from '../../drawing/paint.ts'
import type { Swath } from '../../drawing/schemas.ts'

/**
 * The satellite the site's scenes draw, at `scale` of their size with its
 * middle `at`, its pen lines keeping their weight at any size. Where `beam` is
 * given, the craft's two half swaths open beneath it as the scenes draw them,
 * scaled with it, onto a level `beam.down` pixels below its middle. Each lands
 * on that level as a stretch of the pass's footprint either side of the gap at
 * nadir.
 */
export function satellite(at: svg.Point, scale: number, beam?: { down: number, spec: Swath }): string {
  const beams = beam
    ? marks.swaths(0, marks.CROWN, beam.spec, () => beam.down / scale).flatMap(({ edge, wedge }) => [
      svg.el('path', { class: 'tm-cycle-wash', d: wedge }),
      svg.el('path', { class: 'tm-cycle-edge', d: wedge }),
      svg.el('path', { class: of('footprint'), d: svg.trail(edge) })
    ])
    : []
  return svg.el('g', {
    class     : 'tm-cycle-craft',
    transform : `translate(${svg.xy(at)}) scale(${svg.fixed(scale, 3)})`
  }, [...beams, marks.craft([0, 0])])
}
