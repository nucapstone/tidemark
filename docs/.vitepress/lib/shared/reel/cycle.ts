import * as svg from '@tidemark/kit/drawing'

import type { Aloft } from '../front/aloft/aloft.ts'
import { PLAYHEADS }  from '../front/aloft/playheads.ts'
import type { Cycle } from '../front/cycle/cycle.ts'
import { CYCLE_SAID } from '../front/cycle/network.ts'
import { Said }       from '../front/cycle/said.ts'
import * as schemas   from '../front/cycle/schemas.ts'
import { Filmed }     from './filmed.ts'
import type { Take }  from './frames.ts'

/**
 * The plate over the cycle's ruler through one lap, beneath the fan the frame
 * draws over the whole widget, a line from each pass's pin as it flies to each
 * gauge it covers where the gauge takes its ring, and `playhead` marking the
 * day the cycle has reached on the ruler, or its bar, with the fan, where none
 * is given.
 */
function fanned(said: string, playhead?: Aloft): Take {
  return {
    said   : said,
    frames : delay => {
      const filmed = new Filmed(true, schemas.headed(playhead))
      return filmed.frames(delay, said, frame =>
        [filmed.plated(frame), frame.fan(filmed.ruler), filmed.ruled(frame)])
    }
  }
}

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
 * The fan, the bar marking the cycle's day on the ruler.
 */
export const FAN = fanned(`${CYCLE_SAID}, each pass reaching from its day of the cycle to the gauges `
                          + 'it covers')
/**
 * The plate alone through one lap, each gauge taking a ring as each pass
 * covers it, beside the pass flying and the rings settled so far.
 */
export const RINGS: Take = {
  said   : `${CYCLE_SAID}, as the passes come over one at a time through the cycle`,
  frames : delay => {
    const filmed         = new Filmed(false, schemas.SETTLING)
    const [across, down] = filmed.size
    return filmed.frames(delay, RINGS.said, (frame, cycle) =>
      [filmed.plated(frame), readout(cycle, 'end', [across - 28, down - 74])])
  }
}
/**
 * A take of the grid beneath the satellite flying the ruler, each pass's two
 * half swaths set as points over the sea alone that sweep over the coast as
 * the pass flies, lit as `lit` words it, and the pass named in the gap between
 * them.
 */
const gridded = (lit: string, playhead: Aloft): Take =>
  fanned(`${CYCLE_SAID}, beneath the satellite flying along the cycle’s days, each pass’s two half `
         + 'swaths drawn as a grid of points over the sea alone, sweeping over the coast as the pass '
         + `flies${lit}, the pass named in the gap between them`, playhead)

/**
 * The cycle beneath the satellite as each take of the grid lights it, under
 * the name its playhead goes by: each pass's grid lit alike, fading behind the
 * front of its sweep, or swelling as the front reaches it.
 */
export const GRIDDED = {
  swell : gridded(' and swelling as the pass reaches them', PLAYHEADS.swell),
  swept : gridded('', PLAYHEADS.swept),
  wake  : gridded(' and fading behind the pass', PLAYHEADS.wake)
} as const satisfies Readonly<Record<keyof typeof PLAYHEADS, Take>>
