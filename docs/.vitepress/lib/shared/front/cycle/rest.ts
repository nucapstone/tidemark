import type { Drawing }        from '../../drawing/paint.ts'
import * as svg                from '../../drawing/svg.ts'
import { Frame }               from './frame.ts'
import { Layout }              from './layout.ts'
import { CYCLE_SAID, Network } from './network.ts'
import type { Named }          from './plate.ts'

/**
 * The ids the committed drawing gives its shore, its fade, and the box its pen
 * line is kept inside.
 */
const NAMED: Named = {
  clip  : 'tr-cycle-clip',
  edge  : 'tr-cycle-edge',
  fade  : 'tr-cycle-fade',
  shore : 'tr-cycle-shore'
}

/**
 * The network at rest on its plate, which `mise draw` writes as the file the
 * front page embeds for GitHub and the widget opens on: the land's tint under
 * the shore's pen line, the halo around each place no pass covers, every ring
 * settled, and every place's dot.
 */
export function networkCycle(network = new Network()): Drawing {
  const frame = new Frame(network, new Layout(network.plate))
  return {
    box   : [0, 0, network.plate.width, network.plate.height],
    label : CYCLE_SAID,
    marks : [
      svg.el('defs', {}, [network.plate.defined(NAMED, frame.layout.shown)]),
      network.plate.coast(NAMED),
      frame.gaps,
      frame.rings,
      frame.dots
    ]
  }
}
