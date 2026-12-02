import { range }                              from '@tidemark/kit/drawing'
import { type Rgb, blend, rgb, wcagContrast } from 'culori'

import { inkAt }    from '../../../../docs/.vitepress/lib/shared/front/contours/contours.ts'
import { DEPTHS }   from '../../../../docs/.vitepress/lib/shared/front/contours/schemas.ts'
import * as palette from '../../../../docs/.vitepress/lib/shared/identity/palette.ts'

/**
 * A color laid over whatever sits beneath it at `alpha`.
 */
const faded = (color: string, alpha: number): Rgb => ({ ...rgb(color)!, alpha })

/**
 * The grounds a word or a mark on the sheer surface sits on, one for each of
 * the water's lines passing beneath it, each the page with that line laid over
 * it at its own opacity and the surface laid over both at its share.
 */
function groundsUnder(scheme: palette.Scheme): Rgb[] {
  const { color, [scheme]: share } = palette.TRANSLUCENT.sheer
  return range(0, DEPTHS.lines - 1, 1).map(index => {
    const ink = inkAt(index)
    return blend([
      palette.shadeOf('page', scheme),
      faded(palette.shadeOf(ink.stroke, scheme), ink.opacity),
      faded(palette.shadeOf(color, scheme), share / 100)
    ])
  })
}

/**
 * The lowest contrast `color` keeps against any ground the sheer surface lays
 * over the water under `scheme`.
 */
export const leastOnSheer = (color: string, scheme: palette.Scheme): number =>
  Math.min(...groundsUnder(scheme).map(ground => wcagContrast(color, ground)))
