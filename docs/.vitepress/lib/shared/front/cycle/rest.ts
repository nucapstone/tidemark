import type { Drawing }        from '../../drawing/paint.ts'
import { traced }              from '../../reel/terrain.ts'
import { SOUNDINGS }           from '../aloft/terrain.ts'
import { Frame }               from './frame.ts'
import { Layout }              from './layout.ts'
import { CYCLE_SAID, Network } from './network.ts'
import { namedUnder }          from './plate.ts'

/**
 * The ids the committed drawing gives its plate.
 */
const NAMED = namedUnder('tr-cycle')

/**
 * The network at rest on its plate: the ground of soundings beneath the shore's
 * pen line, the halo around each place no pass covers, every ring settled, and
 * every place's dot.
 */
export function networkCycle(network = new Network()): Drawing {
  const { plate } = network
  return {
    box   : [0, 0, plate.width, plate.height],
    label : CYCLE_SAID,
    marks : new Frame(network, new Layout(plate)).drawn(NAMED, [traced(SOUNDINGS, plate, NAMED.terrain)])
  }
}
