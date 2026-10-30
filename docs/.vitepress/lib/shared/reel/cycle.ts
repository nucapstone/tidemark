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
 * The plate over the cycle's ruler through one lap, beneath the lines the
 * frame draws over the whole widget, a line from each pass's pin as it flies
 * to each gauge it covers where the gauge takes its ring or the playhead's
 * own, and `playhead` marking the day the cycle has reached on the ruler, or
 * its bar where none is given.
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
 * What a take of the cycle says where the satellite flies over the ruler
 * through the cycle with its two half swaths opening beneath it, drawing each
 * pass's two half swaths over the coast as it flies.
 */
const FLOWN = `${CYCLE_SAID}, beneath the satellite flying along the cycle’s days, each pass’s two half `
            + 'swaths drawn over the coast'
/**
 * The cycle beneath the satellite, a bar sweeping each pass's half swaths
 * along its track on a tether from the craft, each gauge taking its ring as
 * the bar crosses it.
 */
export const SWEEP = fanned(`${FLOWN} by a bar sweeping along the pass’s track on a tether from the craft`,
  PLAYHEADS.sweep)
/**
 * The fan beneath the satellite, each pass's half swaths engraved across the
 * coast either side of its dashed track.
 */
export const HATCH = fanned(`${FLOWN} as engraved lines either side of its track, with a line from its day `
                            + 'to each gauge it covers', PLAYHEADS.hatch)
/**
 * The cycle beneath the satellite, each pass's half swaths set as a grid of
 * points over the sea alone and the pass named in the gap between them.
 */
export const GRID = fanned(`${FLOWN} as a grid of points over the sea alone, the pass named in the gap `
                           + 'between them', PLAYHEADS.grid)
