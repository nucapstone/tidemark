/**
 * Everything reachable from `start` by following `next`, in the order it is
 * first reached. A set visits what is added to it while it is being walked, so
 * one pass over it reaches every member, and a member reached twice is kept
 * once.
 *
 * Args:
 *   start : Where the walk begins, which the result always holds.
 *   next  : What one member leads on to.
 */
export function closure<T>(start: T, next: (one: T) => Iterable<T>): Set<T> {
  const reached = new Set([start])
  for (const one of reached) for (const other of next(one)) reached.add(other)
  return reached
}
