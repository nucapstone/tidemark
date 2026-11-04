import { Cycle }   from '../../../lib/shared/front/cycle/cycle.ts'
import { Frame }   from '../../../lib/shared/front/cycle/frame.ts'
import { Layout }  from '../../../lib/shared/front/cycle/layout.ts'
import { KEY }     from '../../../lib/shared/front/cycle/marks.ts'
import { Network } from '../../../lib/shared/front/cycle/network.ts'
import { Ruler }   from '../../../lib/shared/front/cycle/ruler.ts'

/**
 * The network's cycle a moment after its first pass flies, its plate, its
 * ruler, its fan, and its card, beside the plate with the keyboard's focus
 * holding the place most passes cover and the marks of the cycle's key.
 */
export function cycled(): string[] {
  const network = new Network()
  const layout  = new Layout(network.plate)
  const ruler   = new Ruler(network, network.plate.width)
  const flying  = new Frame(network, layout, { cycle: new Cycle(network, network.flights[0]!.day + 0.2) })
  const held    = new Frame(network, layout, { focused: true, pointed: network.most[0] })
  const said    = flying.said
  return [
    flying.rings, flying.dots, flying.tallies, flying.fan(ruler), flying.ruled(ruler),
    said.arrow, said.glyph, said.strip, said.ticks, held.dots, ...KEY.map(one => one.mark)
  ]
}
