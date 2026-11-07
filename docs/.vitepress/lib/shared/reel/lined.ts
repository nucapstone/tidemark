import * as svg from '@tidemark/kit/drawing'

import { PAINTS }     from '../drawing/paint.ts'
import type { Frame } from '../front/cycle/frame.ts'
import { Live }       from '../front/cycle/live.ts'
import type { Ruler } from '../front/cycle/ruler.ts'
import { Stood }      from '../front/cycle/stood.ts'
import { blended }    from '../identity/color.ts'
import { PALETTE }    from '../identity/palette.ts'
import { REELING }    from './schemas.ts'

/**
 * The ink a line takes as it reaches its ring, and the hue it sets off in for
 * each way a pass flies, in the reel's scheme, since resvg mixes no color itself.
 */
const INK  = PALETTE[PAINTS[REELING.scheme].accent]
const HUES = { north: PALETTE.apricot, south: PALETTE['seacaller-lift'] }

/**
 * The lines a reel runs across its plate and its ruler, the plate standing at the
 * reel's corner at `scale` and the ruler `top` down the reel.
 */
export class Lined {
  readonly #ruler : Ruler
  readonly #stood : Stood

  constructor(ruler: Ruler, size: svg.Point, scale: number, top: number) {
    this.#ruler = ruler
    this.#stood = new Stood(size, scale, [0, 0], [0, top])
  }

  /**
   * The lines running at the moment `frame` holds, each path's dashes in its own
   * length, since resvg reads no `pathLength`.
   */
  at(frame: Frame): string[] {
    return new Live(frame).lines(this.#ruler, this.#stood).map(({ age, leave, line, way }) => svg.el('path', Object.assign(line.at(age, leave, line.whole), {
      'fill'           : 'none',
      'stroke'         : blended(INK, HUES[way], 100 * line.ink(age)),
      'stroke-linecap' : 'round'
    })))
  }
}
