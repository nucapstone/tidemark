import * as svg from '@tidemark/kit/drawing'

import type { Drawing }        from '../drawing/paint.ts'
import { Frame }               from '../front/cycle/frame.ts'
import { Layout }              from '../front/cycle/layout.ts'
import { CYCLE_SAID, Network } from '../front/cycle/network.ts'
import { namedUnder }          from '../front/cycle/plate.ts'
import { Ruler }               from '../front/cycle/ruler.ts'
import type { Settling }       from '../front/cycle/schemas.ts'
import { Framing, played }     from './frames.ts'
import { traced }              from './terrain.ts'

/**
 * The id of the box a reel's plate is kept inside.
 */
const CLIP = 'tm-reel-plate'
/**
 * The ids a reel gives its plate.
 */
const NAMED = namedUnder('tm-reel')
/**
 * How far the ruler stands below the plate, `gap`, and above the reel's edge,
 * `foot`, in the reel's pixels.
 */
const SPACING = { foot: 10, gap: 6 }

/**
 * The network's cycle as a reel films it, tuned as `spec` sets it, the plate
 * drawn the reel's width across, its marks at the size the widget draws them on
 * a screen, and the cycle's ruler beneath it the same width, `gap` below the
 * plate and `foot` above the reel's edge.
 */
export class Filmed {
  readonly #box     : svg.Box
  readonly #framing : Framing
  readonly #layout  : Layout
  /**
   * Every level of the terrain the ruler's playhead shows, traced once for every
   * frame to name.
   */
  readonly #levels  : string
  readonly #network = new Network()
  readonly #ruler   : Ruler
  readonly #spec    : Settling
  /**
   * How far down the reel the ruler stands.
   */
  readonly #top     : number

  constructor(spec: Settling) {
    const { plate }         = this.#network
    const { foot, gap }     = SPACING
    const framing           = new Framing(plate.width, plate.height)
    const [, , width, down] = framing.box
    this.#framing = framing
    this.#ruler   = new Ruler(this.#network, width, spec.ruler)
    this.#layout  = new Layout(plate, { scale: framing.scale, size: [width, down] })
    this.#box     = [0, 0, width, down + gap + this.#ruler.box[3] + foot]
    this.#spec    = spec
    this.#top     = down + gap
    this.#levels  = traced(spec.ruler.playhead.terrain, plate, NAMED.terrain)
  }

  /**
   * Every frame of the lap a reel plays, `delay` milliseconds apart, each the
   * plate over the ruler laid on the reel's ground.
   */
  frames(delay: number): Drawing[] {
    return played(delay, this.#network, this.#spec).map(cycle => {
      const frame = new Frame(this.#network, this.#layout, { cycle }, this.#spec)
      return this.#framing.grounded(CYCLE_SAID, [this.#plated(frame), this.#ruled(frame)], this.#box)
    })
  }

  /**
   * The plate at one moment, kept inside its own box.
   */
  #plated(frame: Frame): string {
    const { height, width } = this.#network.plate
    const kept              = svg.el('clipPath', { id: CLIP }, [svg.el('rect', { height, width })])
    return this.#framing.scaled(frame.drawn(NAMED, [kept, this.#levels], { 'clip-path': `url(#${CLIP})` }))
  }

  /**
   * The ruler's marks at one moment, standing beneath the plate.
   */
  #ruled(frame: Frame): string {
    return svg.el('g', { transform: `translate(0 ${svg.fmt(this.#top)})` }, [frame.ruled(this.#ruler)])
  }
}
