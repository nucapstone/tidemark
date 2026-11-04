import * as svg from '@tidemark/kit/drawing'

import type { Drawing }  from '../drawing/paint.ts'
import { Cycle }         from '../front/cycle/cycle.ts'
import { Frame }         from '../front/cycle/frame.ts'
import { Layout }        from '../front/cycle/layout.ts'
import { Network }       from '../front/cycle/network.ts'
import { Ruler }         from '../front/cycle/ruler.ts'
import type { Settling } from '../front/cycle/schemas.ts'
import { Framing }       from './frames.ts'
import { traced }        from './terrain.ts'

/**
 * The id of the box a reel's plate is kept inside.
 */
const CLIP = 'tm-reel-plate'
/**
 * The lap a reel plays, the first that opens and closes as every lap after it
 * does, so the last frame runs on into the first.
 */
const LAP = 2
/**
 * The ids a reel's plate gives its shore, its fade, and the box its pen line is
 * kept inside, beside the prefix of the ids of the terrain's levels it holds.
 */
const NAMED = {
  clip    : 'tm-reel-clip',
  edge    : 'tm-reel-edge',
  fade    : 'tm-reel-fade',
  shore   : 'tm-reel-shore',
  terrain : 'tm-reel-level-'
}
/**
 * How far the ruler stands below the plate, `gap`, and above the reel's edge,
 * `foot`, in the reel's pixels.
 */
const SPACING = { foot: 10, gap: 6 }

/**
 * The network's cycle as a reel films it, tuned as `spec` sets it, the plate
 * drawn `width` pixels across, its marks at the size the widget draws them on
 * a screen, and the cycle's ruler beneath it the same width where the reel
 * draws one, `gap` below the plate and `foot` above the reel's edge.
 */
export class Filmed {
  readonly framing : Framing
  readonly layout  : Layout
  readonly network : Network
  readonly ruler   : Ruler
  readonly size    : readonly [across: number, down: number]

  /**
   * Every level of the terrain the ruler's playhead shows, traced once for every
   * frame to name.
   */
  readonly #levels : string
  readonly #spec   : Settling

  constructor(
    ruled         : boolean,
    spec          : Settling,
    network       : Network        = new Network(),
    { foot, gap } : typeof SPACING = SPACING
  ) {
    const { plate }   = network
    const framing     = new Framing(plate.width, plate.height)
    const [, , width] = framing.box
    const shown       = [width, framing.box[3]] as const
    const ruler       = new Ruler(network, width, spec.ruler)
    const top         = shown[1] + gap
    this.network    = network
    this.ruler      = ruler
    this.framing    = framing
    this.#spec      = spec
    this.#levels    = traced(spec.ruler.playhead?.terrain, plate, NAMED.terrain)
    this.size       = ruled ? [width, top + ruler.box[3] + foot] : shown
    this.layout     = new Layout(plate, {
      box   : this.size,
      plate : { scale: framing.scale, x: 0, y: 0 },
      ruler : { scale: 1, x: 0, y: top },
      size  : shown
    })
  }

  get box(): svg.Box {
    return [0, 0, ...this.size]
  }

  /**
   * Every frame of the lap a reel plays, `delay` milliseconds apart, each the
   * marks `drawn` sets for the frame and its moment, laid on the reel's ground
   * under `said`.
   */
  frames(delay: number, said: string, drawn: (frame: Frame, cycle: Cycle) => readonly string[]): Drawing[] {
    return played(delay, this.network).map(cycle => {
      const frame = new Frame(this.network, this.layout, { cycle }, this.#spec)
      return this.framing.grounded(said, drawn(frame, cycle), this.box)
    })
  }

  /**
   * The plate at one moment, kept inside its own box, the half swaths the
   * ruler's playhead lights, its land's tint under the shore's pen line, the
   * halo around each place no pass covers, every ring landed, every place's
   * dot, and the count rising beside each place a ring lands on.
   */
  plated(frame: Frame): string {
    const { plate } = this.network
    const bounds    = svg.el('rect', { height: plate.height, width: plate.width })
    const kept      = svg.el('clipPath', { id: CLIP }, [bounds])
    const drawn     = [
      frame.ground(NAMED), frame.swaths(NAMED), plate.coast(NAMED), frame.gaps, frame.rings, frame.dots,
      frame.tallies
    ]
    return this.framing.scaled([
      svg.el('defs', {}, [plate.defined(NAMED, frame.layout.shown), kept, this.#levels]),
      svg.el('g', { 'class': frame.scope, 'clip-path': `url(#${CLIP})` }, drawn)
    ])
  }

  /**
   * The ruler's marks at one moment, standing beneath the plate.
   */
  ruled(frame: Frame): string {
    const [, top] = this.layout.ruled([0, 0])
    return svg.el('g', { transform: `translate(0 ${svg.fmt(top)})` }, [frame.ruled(this.ruler)])
  }
}

/**
 * Every moment of the lap a reel plays of `network`'s cycle, `delay`
 * milliseconds apart, as the widget's clock reaches them stepping on from the
 * page's opening one frame at a time.
 */
export function played(delay: number, network = new Network()): Cycle[] {
  const moments: Cycle[] = []
  for (let cycle = Cycle.closing(network); cycle.lap <= LAP; cycle = cycle.advanced(delay / 1000)) {
    if (cycle.lap === LAP) moments.push(cycle)
  }
  return moments
}
