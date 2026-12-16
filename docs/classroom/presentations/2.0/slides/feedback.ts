/**
 * Slide 5, what the lab told us: the first plan on a ruled page the lab edits
 * in pencil, with a band beneath it drawn as slide 3 draws its cutaway, where
 * SWOT reads two federal stations against one datum, the lab's pier stands a
 * kilometer from Portland's station, and the Kennebec's staffs are crossed
 * out. In November two cards rate the survey methods, and on the last beat
 * Stonington takes a bookmark and comes back.
 */
import type { Slide }               from '../../beats/scene.ts'
import { heading }                  from '../../stage/type.ts'
import { band }                     from './feedback-band.ts'
import { november }                 from './feedback-november.ts'
import { plan }                     from './feedback-plan.ts'
import { RECORDING }                from './feedback-said.ts'
import { Pencil }                   from './pencil.ts'
import { clock }                    from './timeline.ts'

/**
 * Slide 5 in its four beats: the lab's advice on the plan, the pier and the
 * Kennebec, November's ratings, and the gauge that comes back.
 */
export const FEEDBACK: Slide = {
  beats : ['The lab\'s advice', 'The pier and the Kennebec', 'November', 'The gauge that comes back'],
  cls   : 'tk-feedback',
  name  : 'What the lab told us',

  draw(sc) {
    heading(sc, 'STAKEHOLDER FEEDBACK', 'What the lab told us')
    const pencil = new Pencil(sc)
    const read   = clock(RECORDING)
    const { page, paint } = plan(sc, pencil)
    const lower  = band(sc, pencil)
    const rated  = november(sc, page)
    sc.tick(s => {
      const now = read(s)
      pencil.frame()
      paint(now)
      lower(now)
      rated(now)
      pencil.place()
    })
  }
}
