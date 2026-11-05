import { Frame } from '../../../lib/shared/front/cycle/frame.ts'
import { KEY }   from '../../../lib/shared/front/cycle/marks.ts'
import { Ruler } from '../../../lib/shared/front/cycle/ruler.ts'
import { LAYOUT, NAMES, NETWORK, flownAt } from './cycle.ts'

/**
 * The network's cycle a moment after its first pass flies, its plate, its
 * ruler, and its card, beside the plate with the keyboard's focus holding the
 * place most passes cover and the marks of the cycle's key.
 */
export function cycled(): string[] {
  const flying = flownAt(NETWORK.flights[0]!.day + 0.2)
  const held   = new Frame(NETWORK, LAYOUT, { focused: true, pointed: NETWORK.most[0] })
  const said   = flying.said
  return [
    ...flying.drawn(NAMES, []), flying.ruled(new Ruler(NETWORK, NETWORK.plate.width)),
    said.arrow, said.glyph, said.strip, said.ticks, held.dots, ...KEY.map(one => one.mark)
  ]
}
