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
 * The plate as a reel draws it through `framing`, kept inside the reel's box
 * `down` pixels tall, so its tinted depths and heights reach the reel's foot
 * beneath the ruler, every level of the terrain the ruler's playhead shows
 * traced once for every frame to name.
 */
export class Plated {
  readonly #framing : Framing
  readonly #kept    : string
  readonly #levels  : string

  constructor(plate: Plate, framing: Framing, spec: Settling, down: number) {
    const box     = { height: svg.fmt(down / framing.scale), width: plate.width }
    this.#framing = framing
    this.#kept    = svg.el('clipPath', { id: CLIP }, [svg.el('rect', box)])
    this.#levels  = traced(spec.ruler.playhead.terrain, plate, NAMED.terrain)
  }

  /**
   * The plate at the moment `frame` holds.
   */
  at(frame: Frame): string {
    return this.#framing.scaled(frame.drawn(NAMED, [this.#kept, this.#levels], { 'clip-path': `url(#${CLIP})` }))
  }
}
