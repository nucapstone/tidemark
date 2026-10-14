import { KEPT, PUBLISHERS, holdingOf } from '../../../lib/shared/holdings.ts'
import type { Chain }                  from '../../../lib/shared/sources/clone.ts'

/**
 * Where a wire leaves a node and where it lands, on the stage the clone is
 * drawn on.
 */
export type Box = DOMRect | null

/**
 * One wire of the clone, a path from where a place's data starts to where it
 * lands, beside the place or the service it feeds, where it starts, the side
 * it belongs to, and the port it lands on, where it lands on a tile's edge.
 */
export interface Wire {
  d     : string
  from  : string
  id    : string
  kind  : string
  side  : string
  port? : readonly [number, number]
}

/**
 * Where the clone stands the service `key` on the side `side`, which is the
 * side's row of chips on a phone, where its wires leave together.
 */
const serviceAt = (compact: boolean, key: string, side: string): string =>
  compact ? `.tm-clone-top[data-side="${side}"] .tm-clone-chips` : `[data-node="${key}"]`

/**
 * The wires into the place `key` names, one from each service it is built from,
 * their ports spread across the tile's top in the order the services stand so
 * no two cross, and one from each other place it is built from, which meets the
 * place's side at the middle of its drawing.
 */
export function fed(key: string, at: (selector: string) => Box, compact: boolean): Wire[] {
  const holding = holdingOf(key)
  const placed  = at(tileOf(key))
  if (!placed) return []
  const edgeOf   = at('.tm-clone-shelf')!.y
  const services = PUBLISHERS.filter(publisher => holding.built.includes(publisher.key)).map(publisher => publisher.key)
  const served   = services.flatMap((from, index): Wire[] => {
    const node = at(serviceAt(compact, from, holding.side))
    if (!node) return []
    const [sx, sy] = [node.x + node.width / 2, node.bottom]
    const share    = services.length === 1 || compact ? 0.5 : 0.3 + 0.4 * index / (services.length - 1)
    const [ex, ey] = [placed.x + placed.width * share, compact ? edgeOf : placed.y]
    const bend     = Math.max((ey - sy) * 0.55, 18)
    return [{ d: `M${sx} ${sy} C${sx} ${sy + bend}, ${ex} ${ey - bend}, ${ex} ${ey}`, from, id: `${key}-${from}`, kind: key, port: [ex, ey], side: holding.side }]
  })
  const built = holding.built.filter(name => KEPT.has(name)).flatMap((from): Wire[] => {
    const [node, well] = [at(tileOf(from)), at(`${tileOf(from)} .tm-clone-well`)]
    if (!node || !well) return []
    const [x, y] = [node.x + node.width / 2, well.y + well.height / 2]
    return [{
      d    : compact ? `M${x} ${node.bottom} L${x} ${placed.y}` : `M${node.right} ${y} C${node.right + 14} ${y}, ${placed.x - 14} ${y}, ${placed.x} ${y}`,
      from : from,
      id   : `${key}-${from}`,
      kind : key,
      side : holding.side
    }]
  })
  return [...served, ...built]
}

/**
 * The traced paths from one side's instrument down to each service it
 * publishes to.
 */
export function traced(chain: Chain, at: (selector: string) => Box, compact: boolean): Wire[] {
  const instrument = at(`[data-instrument="${chain.side}"]`)
  if (!instrument) return []
  const ix = instrument.x + instrument.width * (chain.side === 'gauge' ? 0.44 : 0.5)
  const iy = instrument.y + instrument.height * (chain.side === 'gauge' ? 0.44 : 0.36)
  return chain.publishers.flatMap((publisher): Wire[] => {
    const node = at(serviceAt(compact, publisher.key, chain.side))
    if (!node) return []
    const tx = node.x + node.width / 2
    return [{ d: `M${ix} ${iy} C${ix} ${node.y - 26}, ${tx} ${iy + 30}, ${tx} ${node.y}`, from: 'instrument', id: `${chain.side}-${publisher.key}`, kind: publisher.key, side: chain.side }]
  })
}

/**
 * Where the clone stands the tile of the place `key`.
 */
export const tileOf = (key: string): string => `.tm-clone-tile[data-node="${key}"]`
