import * as svg from '@tidemark/kit/drawing'

import type { Cycle } from '../front/cycle/cycle.ts'
import { CYCLE_SAID } from '../front/cycle/network.ts'
import { Said }       from '../front/cycle/said.ts'
import * as schemas   from '../front/cycle/schemas.ts'
import { Filmed }     from './filmed.ts'
import type { Take }  from './frames.ts'

/**
 * The plate over the cycle's ruler through one lap, a line running from each
 * pass's pin as it flies to each gauge it covers, where the gauge takes its
 * ring, and `playhead` marking the day the cycle has reached on the ruler.
 */
function fanned(playhead: schemas.Playhead, said: string): Take {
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
export const FAN = fanned('bar', `${CYCLE_SAID}, each pass reaching from its day of the cycle to the gauges `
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
 * The fan, the satellite flying over the ruler through the cycle above its
 * nadir line, which drops to the day it has reached.
 */
export const NADIR = fanned('nadir', `${FAN.said}, beneath the satellite flying along the `
                                   + 'cycle’s days')
/**
 * The fan, the satellite flying over the ruler through the cycle with its two
 * half swaths opening beneath it, which light on the coast as each pass flies.
 */
export const SWATHS = fanned('swaths', `${FAN.said}, beneath the satellite flying along the cycle’s days `
                                     + 'with each pass’s two half swaths lit on the coast')
/**
 * The fan, the satellite drawn small on the ruler's rule, flying along it
 * through the cycle with the days it has just flown lit behind it.
 */
export const TRAIL = fanned('trail', `${FAN.said}, the satellite flying small along the rule `
                                   + 'with the days it has just flown lit behind it')
