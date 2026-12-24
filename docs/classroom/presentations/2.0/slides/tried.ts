/**
 * Slide 11, what didn't work and why: the 27 corrections SWOT's error could be
 * judged on run from one bar into three verdicts, each shown by a picture,
 * Seavey's tide sliding into line, the season running opposite to the GNSS
 * correction, and an overpass crossing the partner gauges. Then the verdicts
 * fold into three columns and the floor's plot stands under them, the shared
 * error that an average never gets under.
 */
import type { Slide } from '../../beats/scene.ts'
import { heading } from '../../stage/type.ts'
import { ROWS } from './tried-data.ts'
import { floor, fold } from './tried-floor.ts'
import { ledger } from './tried-flow.ts'
import { leveling, overpass, pinned } from './tried-pictures.ts'
import { RECORDING, SAID } from './tried-said.ts'
import { tide, waves } from './tried-tide.ts'
import { clock } from './timeline.ts'

/**
 * Slide 11 in its five beats: the bar, the verdicts held and failed, the open
 * seven, the floor, and the close.
 */
export const TRIED: Slide = {
  beats: ['Shrinking the error', 'Four held, sixteen failed', 'Seven still open', 'The floor', 'The close'],
  cls: 'tk-tried',
  name: 'What didn’t work, and why',

  draw(sc) {
    const read = clock(RECORDING)
    heading(sc, 'DISCUSSION', 'What didn’t work, and why')
    const gone = sc.g({})
    const verdicts = sc.g({})
    const book = ledger(sc, gone, verdicts)
    const sides = ROWS.map(() => sc.g({}))
    const locs = ROWS.map(() => sc.g({}, gone))
    const held = tide(sc, sides[0]!)
    const failed = waves(sc, sides[1]!)
    const open = overpass(sc, sides[2]!)
    const steps = leveling(sc, locs[1]!)
    const pins = [pinned(sc, locs[0]!, ROWS[0]!, SAID.seavey), pinned(sc, locs[2]!, ROWS[2]!, SAID.harbor)]
    const plot = floor(sc)
    let drawn: number | undefined
    sc.tick(s => {
      const now = read(s)
      // Every mark follows from `now`, and a repeated write would still redraw the slide
      if (now === drawn) return
      drawn = now
      book.paint(now)
      for (const part of [held, failed, open, steps, ...pins, plot]) part.paint(now)
      fold(
        now,
        gone,
        book.rows.map(row => row.tg),
        sides
      )
    })
  }
}
