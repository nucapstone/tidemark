/**
 * Slide 9, eight of seventeen targets within 5 cm: each low-cost gauge stands
 * on the coast at its site and on a chart of its offset against its spread,
 * where the offset's band and the spread's band, and the square they share,
 * pick out the ten, the eight, and the nine, and the axis widens to take in
 * the four that miss by tens of centimeters.
 */
import type { Slide }                    from '../../beats/scene.ts'
import { heading }                       from '../../stage/type.ts'
import { clock }                         from './timeline.ts'
import { chart }                         from './targets-chart.ts'
import { callouts }                      from './targets-callouts.ts'
import { coast }                         from './targets-coast.ts'
import { figures }                       from './targets-figures.ts'
import { RECORDING }                     from './targets-said.ts'

/**
 * Slide 9 in its five beats: the seventeen, the ten, the eight, the nine, and
 * the four.
 */
export const TARGETS_SLIDE: Slide = {
  beats : ['The seventeen', 'The ten', 'The eight', 'The nine', 'The four'],
  cls   : 'tk-targets',
  name  : '8 of 17 targets within 5 cm',

  draw(sc) {
    const read   = clock(RECORDING)
    heading(sc, 'RESULT 2', '8 of 17 Targets Within 5 cm')
    const shore  = coast(sc)
    const plot   = chart(sc, shore.sites)
    const notes  = figures(sc)
    const cards  = callouts(sc, sc.svg, shore.sites)
    sc.tick(s => {
      const now = read(s)
      shore.paint(now)
      plot.paint(now)
      notes.paint(now)
      cards.paint(now)
    })
  }
}
