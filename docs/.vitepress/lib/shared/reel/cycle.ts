import * as svg from '@tidemark/kit/drawing'

import type { Aloft } from '../front/aloft/aloft.ts'
import { playheads }  from '../front/aloft/playheads.ts'
import type { Cycle } from '../front/cycle/cycle.ts'
import { CYCLE_SAID } from '../front/cycle/network.ts'
import { Said }       from '../front/cycle/said.ts'
import * as schemas   from '../front/cycle/schemas.ts'
import { Filmed }     from './filmed.ts'
import type { Take }  from './frames.ts'
import { REELING }    from './schemas.ts'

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
 * Every playhead flying the craft as a reel draws it, easing a pass's light to
 * none where it would stand at the reel's least.
 */
const REELED = playheads({ least: REELING.least })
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
 * A take of the swaths beneath the satellite flying the ruler, each pass's two
 * half swaths lit over the coast as `lit` words it, each gauge taking its ring
 * as the pass covers it.
 */
const swathed = (lit: string, playhead: Aloft): Take =>
  fanned(`${CYCLE_SAID}, beneath the satellite flying along the cycle’s days, each pass’s two half `
         + `swaths ${lit}, each gauge taking its ring as the pass covers it`, playhead)

/**
 * The words every take of the swaths shares for how it lights them.
 */
const LAID = 'unrolled along the track as light over the water alone'
/**
 * The cycle beneath the satellite as each take of the swaths lays them over its
 * own ground, under the name its playhead goes by.
 */
export const SWATHED = {
  base      : swathed(LAID, REELED.base),
  contoured : swathed(`${LAID}, over a quiet ground of contour lines`, REELED.contoured),
  grounds   : swathed(`${LAID}, over two clearly different grounds of land and sea`, REELED.grounds),
  soundings : swathed(`${LAID}, over tinted steps of depth and height`, REELED.soundings)
} as const satisfies Readonly<Record<keyof typeof REELED, Take>>
