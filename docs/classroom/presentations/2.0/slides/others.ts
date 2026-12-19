/**
 * Slide 4, what others measured: a globe forming under SWOT's orbit, turning
 * in on each study's place in turn, with a ledger of the four studies beside
 * it. As each turn lands, the study's instrument lifts off the globe, arcs
 * over to its ledger entry, and sets down as the entry's own glyph, where the
 * entry opens on its figure and the plot of what the study found. The last
 * turn lands on Maine, where SWOT crosses over a new gauge.
 */
import type { Slide }                                             from '../../beats/scene.ts'
import { heading }                                                from '../../stage/type.ts'
import { buildCouriers, buildLedger, flyCouriers, openLedger }    from './ledger.ts'
import { aimFocus, buildOrb, flyOrbit, placeMarks, pose, sizeOrb } from './orb.ts'
import { MOMENTS, type Moment }                                   from './studies.ts'

/**
 * Slide 4 in its five beats: the globe forming under SWOT's orbit, then each
 * study's place in turn.
 */
export const OTHERS: Slide = {
  beats : ['The orbit', 'Bass Strait', 'The East Coast', 'The Atlantic', 'Maine'],
  cls   : 'tk-others',
  name  : 'What others measured',

  draw(sc) {
    heading(sc, 'RELATED WORK', 'What others measured')
    const lapses = new Map<Moment, number>()
    const lapse  = (key: Moment): number => lapses.get(key) ?? -1
    const orb    = buildOrb(sc)
    const { entries, ledger } = buildLedger(sc, lapse)
    const couriers = buildCouriers(sc)

    sc.tick(s => {
      const since = [0, 1, 2, 3, 4].map(beat => s.p(beat, 1e4, 0, v => v) * 1e4)
      for (const [moment, [beat, delay]] of Object.entries(MOMENTS) as [Moment, readonly [number, number]][]) {
        lapses.set(moment, since[beat]! - delay)
      }
      const frame = pose(since, s.seconds(), lapse)
      sizeOrb(orb, frame)
      flyOrbit(orb, frame)
      placeMarks(orb, frame)
      const { act, heights, tops } = openLedger(ledger, entries, lapse)
      aimFocus(orb, frame, act)
      flyCouriers(couriers, entries, frame, tops, heights)
    })
  }
}
