import * as svg from '@tidemark/kit/drawing'

import type { Frame }             from '../front/cycle/frame.ts'
import { type Plate, namedUnder } from '../front/cycle/plate.ts'
import type { Settling }          from '../front/cycle/schemas.ts'
import type { Framing }           from './frames.ts'
import { traced }                 from './terrain.ts'

/**
 * The id of the box a reel's plate is kept inside.
 */
const CLIP = 'tm-reel-plate'
/**
 * The ids a reel gives its plate.
 */
const NAMED = namedUnder('tm-reel')

/**
 * The plate as a reel draws it through `framing`, kept inside its own box, every
 * level of the terrain the ruler's playhead shows traced once for every frame to
 * name.
 */
export class Plated {
  readonly #framing : Framing
  readonly #levels  : string
  readonly #plate   : Plate

  constructor(plate: Plate, framing: Framing, spec: Settling) {
    this.#framing = framing
    this.#levels  = traced(spec.ruler.playhead.terrain, plate, NAMED.terrain)
    this.#plate   = plate
  }

  /**
   * The plate at the moment `frame` holds.
   */
  at(frame: Frame): string {
    const { height, width } = this.#plate
    const kept              = svg.el('clipPath', { id: CLIP }, [svg.el('rect', { height, width })])
    return this.#framing.scaled(frame.drawn(NAMED, [kept, this.#levels], { 'clip-path': `url(#${CLIP})` }))
  }
}
