/**
 * Slide 12 follows Port Clyde from a single gauge into the network fit.
 * The four steps play in the order the speaker gives them, then the
 * Kennebec's open places show which gauges no pass reaches.
 */
import type { Slide } from '../../beats/scene.ts'
import { heading }    from '../../stage/type.ts'
import { offset }     from './next-bars.ts'
import { network }    from './next-network.ts'
import { plan }       from './next-plan.ts'
import { RECORDING }  from './next-said.ts'
import { clock }      from './timeline.ts'

export const NEXT: Slide = {
  beats : ['One gauge', 'The network fit', 'Testing the fit', 'The Kennebec'],
  cls   : 'tk-next',
  name  : 'Where this goes next',

  draw(sc) {
    const read = clock(RECORDING)
    heading(sc, 'NEXT STEPS', NEXT.name)
    const one   = offset(sc)
    const row   = network(sc)
    const steps = plan(sc, row.first)
    sc.tick(scene => {
      const now = read(scene)
      one(now)
      row.paint(now)
      steps(now)
    })
  }
}
