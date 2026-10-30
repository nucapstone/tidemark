import * as svg from '@tidemark/kit/drawing'

import type { Drawing }        from '../drawing/paint.ts'
import { Cycle }               from '../front/cycle/cycle.ts'
import { Frame }               from '../front/cycle/frame.ts'
import { Layout }              from '../front/cycle/layout.ts'
import { CYCLE_SAID, Network } from '../front/cycle/network.ts'
import { Ruler }               from '../front/cycle/ruler.ts'
import { Said }                from '../front/cycle/said.ts'
import { Framing, type Take }  from './frames.ts'
import { REELING }             from './schemas.ts'

/**
 * The ids a reel's plate gives its shore, its fade, and the box its pen line is
 * kept inside.
 */
const NAMED = {
  clip  : 'tm-reel-clip',
  edge  : 'tm-reel-edge',
  fade  : 'tm-reel-fade',
  shore : 'tm-reel-shore'
}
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
 * How far the ruler stands below the plate, `gap`, and above the reel's edge,
 * `foot`, in the reel's pixels.
 */
const SPACING = { foot: 10, gap: 6 }

/**
 * The network's cycle as a reel films it, the plate drawn `width` pixels
 * across, its marks at the size the widget draws them on a screen, and the
 * cycle's ruler beneath it the same width where the reel draws one, `gap`
 * below the plate and `foot` above the reel's edge.
 */
class Filmed {
  readonly framing : Framing
  readonly layout  : Layout
  readonly network : Network
  readonly ruler   : Ruler
  readonly size    : readonly [across: number, down: number]

  constructor(ruled: boolean, network = new Network(), width = REELING.width, { foot, gap } = SPACING) {
    const { plate } = network
    const framing   = new Framing(plate.width, plate.height, width)
    const shown     = [width, framing.box[3]] as const
    const ruler     = new Ruler(network, width)
    const top       = shown[1] + gap
    this.network    = network
    this.ruler      = ruler
    this.framing    = framing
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
    return played(delay, this.network).map(cycle =>
      this.framing.grounded(said, drawn(new Frame(this.network, this.layout, { cycle }), cycle), this.box))
  }

  /**
   * The plate at one moment, kept inside its own box, its land's tint under
   * the shore's pen line, the halo around each place no pass covers, every
   * ring landed, every place's dot, and the count rising beside each place a
   * ring lands on.
   */
  plated(frame: Frame): string {
    const { plate } = this.network
    const bounds    = svg.el('rect', { height: plate.height, width: plate.width })
    const kept      = svg.el('clipPath', { id: CLIP }, [bounds])
    const drawn     = [plate.coast(NAMED), frame.gaps, frame.rings, frame.dots, frame.tallies]
    return this.framing.scaled([
      svg.el('defs', {}, [plate.defined(NAMED, frame.layout.shown), kept]),
      svg.el('g', { 'clip-path': `url(#${CLIP})` }, drawn)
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
 * milliseconds apart.
 */
export const played = (delay: number, network = new Network()): Cycle[] =>
  Cycle.closing(network).lapped(LAP, delay / 1000)

/**
 * What the reel says beside a plate at one moment, its figure standing `at`
 * and its words set from there toward `anchor`, over a stretch of the plate
 * left open: the pass flying, the way it flies and its day, and `tally`, the
 * rings settled so far where no other count is given, as the widget's card
 * words them.
 */
export function readout(cycle: Cycle, anchor: 'end' | 'start', at: svg.Point, tally?: string): string {
  const [x, y]                               = at
  const { day, number, tally: settled, way } = Said.moving(cycle).words
  return svg.el('g', { 'text-anchor': anchor }, [
    svg.words(number, { class: 'tm-reel-figure', x: x, y: y }),
    svg.words(`${way} · ${day}`, { class: 'tm-reel-words', x: x, y: y + 24 }),
    svg.words(tally ?? `${settled.value}${settled.of}`, { class: 'tm-reel-words', x: x, y: y + 44 })
  ])
}

/**
 * The plate alone through one lap, each gauge taking a ring as each pass
 * covers it, beside the pass flying and the rings settled so far.
 */
export const RINGS: Take = {
  said   : `${CYCLE_SAID}, as the passes come over one at a time through the cycle`,
  frames : delay => {
    const filmed         = new Filmed(false)
    const [across, down] = filmed.size
    return filmed.frames(delay, RINGS.said, (frame, cycle) =>
      [filmed.plated(frame), readout(cycle, 'end', [across - 28, down - 74])])
  }
}

/**
 * The plate over the cycle's ruler through one lap, a line running from each
 * pass's pin as it flies to each gauge it covers, where the gauge takes its
 * ring.
 */
export const FAN: Take = {
  said   : `${CYCLE_SAID}, each pass reaching from its day of the cycle to the gauges it covers`,
  frames : delay => {
    const filmed = new Filmed(true)
    return filmed.frames(delay, FAN.said, frame =>
      [filmed.plated(frame), frame.fan(filmed.ruler), filmed.ruled(frame)])
  }
}
