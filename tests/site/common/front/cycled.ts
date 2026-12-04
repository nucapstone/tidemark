import { Frame }                           from '../../../../docs/.vitepress/lib/shared/front/cycle/frame.ts'
import { KEY }                             from '../../../../docs/.vitepress/lib/shared/front/cycle/marks.ts'
import { Ruler }                           from '../../../../docs/.vitepress/lib/shared/front/cycle/ruler.ts'
import { LAYOUT, NAMES, NETWORK, flownAt } from './cycle.ts'
import { drawnSky, drawnStrip, drawnTicks, drawnTraces } from './drawn.ts'

/**
 * The network's cycle a moment after its first pass flies, its plate, its
 * ruler, and its card over its stars, then the card's strip once
 * that pass has reached its places, beside the plate with the keyboard's focus
 * holding the place most passes cover and the marks of the cycle's key.
 */
export function cycled(): string[] {
  const [first] = NETWORK.flights
  const flying  = flownAt(first!.day + 0.2)
  const reached = flownAt(first!.day + 1).said
  const held    = new Frame(NETWORK, LAYOUT, { focused: true, pointed: NETWORK.most[0] })
  const said    = flying.said
  return [
    ...flying.drawn(NAMES, []), flying.ruled(new Ruler(NETWORK, NETWORK.plate.width)),
    said.arrow, said.glyph, drawnSky(), drawnStrip(said.stripped('cycled')), drawnTicks(said.ticked.marks),
    drawnStrip(reached.stripped('reached')), drawnTraces(),
    held.dots, ...KEY.map(one => one.mark)
  ]
}
