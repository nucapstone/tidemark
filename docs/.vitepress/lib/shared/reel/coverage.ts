import * as svg from '@tidemark/kit/drawing'

import type { Cycle }              from '../front/cycle/cycle.ts'
import type { Flight }             from '../front/cycle/flight.ts'
import { SETTLING, type Settling } from '../front/cycle/schemas.ts'
import * as network                from '../schedule/network.ts'
import { PLATE }                   from '../schedule/ring.ts'
import { HALVES }                  from '../schedule/schedule.ts'
import { readout }                 from './cycle.ts'
import { played }                  from './filmed.ts'
import { Framing, type Take }      from './frames.ts'

/**
 * How the coverage map fills the reel.
 */
const FRAMING = new Framing(PLATE.width, PLATE.height)
/**
 * The start of the id of the box each pass's half swaths are kept inside,
 * which ends on the pass's place among the flights of the cycle.
 */
export const SWEPT = 'tm-reel-sweep'

/**
 * How many passes have laid their half swaths at `cycle`'s moment, out of
 * every pass the cycle flies, counting down to none as the cycle closes.
 */
function counted({ flying, leave, network: { flights } }: Cycle): string {
  return `${Math.round((flights.indexOf(flying) + 1) * (1 - leave))} / ${flights.length} passes`
}

/**
 * The coverage map at one moment of the cycle, each pass's half swaths laid
 * over the sea as it flies and the water a step deeper under each pass laid
 * over it, every half swath lifting off together as the cycle closes.
 */
function covered(cycle: Cycle): string {
  const bands = cycle.network.flights.map((flight, index) => swept(flight, cycle.time, `${SWEPT}-${index}`))
  const laid  = svg.el('g', { opacity: svg.fixed(1 - cycle.leave, 3) }, [network.halves(PLATE, bands)])
  return FRAMING.scaled(network.networkAtRest(PLATE, laid).marks)
}

/**
 * The half swaths of `flight` as far as the satellite has laid them at `time`,
 * from where it comes onto the plate to where it has reached, which it sweeps
 * from as its fan lines set off to as its last ring lands, kept inside a box
 * of its own under `id`, or nothing before it comes on.
 */
function swept(flight: Flight, time: number, id: string, { fan }: Settling = SETTLING): string {
  const share = svg.smoothstep((time - flight.day + fan.lead) / (fan.lead + fan.spread))
  if (share === 0) return ''
  const outlines      = HALVES.get(flight.number)!
  const { foot, top } = spanOf(outlines)
  const reach         = (foot - top) * share
  const kept          = svg.el('clipPath', { id }, [svg.el('rect', {
    height : reach,
    width  : PLATE.width,
    y      : flight.north ? foot - reach : top
  })])
  return svg.el('g', { 'clip-path': `url(#${id})` }, [kept, ...network.swathBands(PLATE, outlines)])
}

/**
 * How far down the plate a pass's two half swaths run, from the top of the
 * higher to the foot of the lower.
 */
export function spanOf(outlines: readonly (readonly svg.Point[])[]): { foot: number, top: number } {
  const downs = outlines.flatMap(outline => outline.map(point => PLATE.project(point)[1]))
  return { foot: Math.max(...downs), top: Math.min(...downs) }
}

/**
 * The coast the pass schedule's map draws, through one lap of the cycle, each
 * pass laying its two half swaths over the sea as it flies, from where it comes
 * onto the coast to where it leaves, until the water lies a step deeper for
 * each pass whose swath reaches it, beside the pass flying and the passes
 * laid so far.
 */
export const COVERAGE: Take = {
  said   : `${network.NETWORK_SAID}, each pass laying them over the sea as it flies through the cycle`,
  frames : delay => played(delay).map(cycle =>
    FRAMING.grounded(COVERAGE.said, [covered(cycle), readout(cycle, 'start', [28, 56], counted(cycle))]))
}
