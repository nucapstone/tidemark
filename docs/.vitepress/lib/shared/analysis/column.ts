/**
 * Holds the pin of the named box between the head and the foot of its
 * column, so the box stands no higher than one gap above the highest of the
 * column's other boxes and no lower than one gap below the lowest, where the
 * sweeps set each, or where the sweeps set the box itself where it already
 * stands past that end, so a box alone in its column stays where they set it.
 *
 * Returns:
 *   The pin, below the top the sweeps gave the box, upward where negative.
 */
export function ended(
  column : readonly string[],
  name   : string,
  free   : ReadonlyMap<string, number>,
  height : (name: string) => number,
  gap    : (upper: string, lower: string) => number,
  pin    : number
): number {
  const others = column.filter(one => one !== name)
  if (others.length === 0) return 0
  const [head] = others.toSorted((one, two) => free.get(one)! - free.get(two)!)
  const [foot] = others.toSorted((one, two) => free.get(two)! + height(two) - free.get(one)! - height(one))
  const own    = free.get(name)!
  return Math.min(
    Math.max(pin, Math.min(free.get(head!)! - gap(name, head!) - height(name) - own, 0)),
    Math.max(free.get(foot!)! + height(foot!) + gap(foot!, name) - own, 0)
  )
}

/**
 * Settles one column on the middle each of its boxes takes as its target,
 * writing each top into `top`. A column with no pinned box sorts by each
 * box's target, packs each below the last at least `gap` apart, and shifts
 * the whole column by the mean of how far each box missed, so the column stays
 * centered on its targets. A column holding a pin sorts by each box's top
 * instead, the pinned box first where two tops tie, so a lane shorter than the
 * box never sorts above it at one top. A pinned box holds the top its target
 * sets, the boxes below it pushed down and those above lifted clear, and the
 * column then pushed down wherever a box stands above `floor`.
 */
export function settled(column: readonly string[], {
  floor,
  gap,
  height,
  order,
  pins,
  targets,
  top
}: {
  floor   : number
  gap     : (upper: string, lower: string) => number
  height  : (name: string) => number
  order   : ReadonlyMap<string, number>
  pins    : ReadonlyMap<string, number>
  targets : ReadonlyMap<string, number>
  top     : Map<string, number>
}): void {
  const goal   = (name: string): number => targets.get(name)! - height(name) / 2
  const pinned = column.some(name => pins.has(name))
  const sorted = pinned
    ? column.toSorted((one, two) => goal(one) - goal(two) || Number(pins.has(two)) - Number(pins.has(one)) || order.get(one)! - order.get(two)!)
    : column.toSorted((one, two) => targets.get(one)! - targets.get(two)! || order.get(one)! - order.get(two)!)

  sorted.reduce((bottom, name, index) => {
    const least = index > 0 ? bottom + gap(sorted[index - 1]!, name) : -Infinity
    top.set(name, pinned && pins.has(name) ? goal(name) : Math.max(goal(name), least))
    return Math.max(bottom, top.get(name)! + height(name))
  }, -Infinity)

  if (!pinned) {
    const drift = sorted.reduce((sum, name) => sum + top.get(name)! - goal(name), 0) / sorted.length
    sorted.forEach(name => top.set(name, top.get(name)! - drift))
    return
  }

  sorted.toReversed().reduce((ceiling, name, index, upward) => {
    const most = index > 0 ? ceiling - gap(name, upward[index - 1]!) : Infinity
    top.set(name, Math.min(top.get(name)!, most - height(name)))
    return top.get(name)!
  }, Infinity)
  sorted.reduce((bottom, name, index) => {
    top.set(name, Math.max(top.get(name)!, index > 0 ? bottom + gap(sorted[index - 1]!, name) : floor))
    return top.get(name)! + height(name)
  }, floor)
}
