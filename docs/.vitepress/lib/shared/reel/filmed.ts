import * as svg from '@tidemark/kit/drawing'

import type { Drawing }        from '../drawing/paint.ts'
import { Frame }               from '../front/cycle/frame.ts'
import { Layout }              from '../front/cycle/layout.ts'
import { CYCLE_SAID, Network } from '../front/cycle/network.ts'
import { Ruler }               from '../front/cycle/ruler.ts'
import type { Settling }       from '../front/cycle/schemas.ts'
import { Framing, played }     from './frames.ts'
import { Lined }               from './lined.ts'
import { Plated }              from './plated.ts'

/**
 * How far the ruler stands below the plate, `gap`, and above the reel's edge,
 * `foot`, in the reel's pixels.
 */
const SPACING = { foot: 10, gap: 6 }
/**
 * The network's cycle as a reel films it, tuned as `spec` sets it, the plate
 * drawn the reel's width across and on down to its foot, its marks at the size
 * the widget draws them on a screen, and the cycle's ruler the same width in a
 * dark wash the plate shows through, the band standing beneath the plate's own
 * height with the ruler `gap` below its top and `foot` above the reel's edge,
 * the lines running across both.
 */
export class Filmed {
  /**
   * The wash the ruler stands in, from the foot of the plate's own height to
   * the reel's edge.
   */
  readonly #band    : string
  readonly #box     : svg.Box
  readonly #layout  : Layout
  readonly #lined   : Lined
  readonly #network = new Network()
  readonly #plated  : Plated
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
    this.#ruler   = new Ruler(this.#network, width, spec.ruler)
    this.#layout  = new Layout(plate, { scale: framing.scale, size: [width, down] })
    this.#box     = [0, 0, width, down + gap + this.#ruler.box[3] + foot]
    this.#band    = svg.el('rect', { class: 'tr-reel-band', height: this.#box[3] - down, width, y: down })
    this.#spec    = spec
    this.#top     = down + gap
    this.#plated  = new Plated(plate, framing, spec, this.#box[3])
    this.#lined   = new Lined(this.#ruler, [width, this.#box[3]], framing.scale, this.#top)
  }

  /**
   * Every frame of the lap a reel plays, `delay` milliseconds apart, each the
   * plate over the reel's whole box, the band and the ruler over its foot, and
   * the lines running across both.
   */
  frames(delay: number): Drawing[] {
    return played(delay, this.#network, this.#spec).map(cycle => {
      const frame = new Frame(this.#network, this.#layout, { cycle }, this.#spec)
      const marks = [this.#plated.at(frame), this.#band, this.#ruled(frame), ...this.#lined.at(frame)]
      return { box: this.#box, label: CYCLE_SAID, marks }
    })
  }

  /**
   * The ruler's marks at one moment, standing beneath the plate.
   */
  #ruled(frame: Frame): string {
    return svg.el('g', { transform: `translate(0 ${svg.fmt(this.#top)})` }, [frame.ruled(this.#ruler)])
  }
}
