/**
 * The instruments slide 4 draws, each a small silhouette in its own hue.
 */
import type { Scene } from '../../beats/scene.ts'

/**
 * A study's instrument: a buoy, a station, a tide staff, or the new gauge.
 */
export type Glyph = 'buoy' | 'pier' | 'staff' | 'station'

/**
 * The glyphs' outlines, centered on the origin and about 22 units tall.
 */
const SHAPES: Record<Glyph, string> = {
  buoy: 'M-10 0H-2V-11H2V0H10Q9 10 0 10Q-9 10 -10 0Z',
  pier: 'M-11 -24H11Q17 -24 17 -18V-11Q17 -5 11 -5H7L13 6Q0 9.5 -13 6L-7 -5H-11Q-17 -5 -17 -11V-18Q-17 -24 -11 -24Z',
  staff: 'M-5 -11H1V-6H6V-2H1V2H6V6H1V11H-5Z',
  station: 'M-8 10V-2L0 -10L8 -2V10Z'
}

/**
 * One instrument's silhouette, in its hue under the ink's outline.
 */
export function glyph(sc: Scene, kind: Glyph, parent: Element): SVGGElement {
  const group = sc.g({}, parent)
  sc.el(
    'path',
    {
      class: `tk-glyph tk-glyph-${kind}`,
      d: SHAPES[kind],
      transform: kind === 'pier' ? 'translate(0 5.5) scale(0.68)' : null
    },
    group
  )
  return group
}
