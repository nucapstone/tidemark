import type { UseMemoizeCache } from '@vueuse/core'

/**
 * A cache of at most `limit` values, in the shape `useMemoize` takes for its
 * `cache`, which moves each value it reads or writes to the end of its order
 * and, once a write takes it past `limit`, drops the value at the front, the
 * one read or written longest ago.
 */
export function recent<Value>(limit: number): UseMemoizeCache<string, Value> {
  const held = new Map<string, Value>()
  return {
    clear  : () => { held.clear() },
    delete : key => { held.delete(key) },
    has    : key => held.has(key),

    get: key => {
      const value = held.get(key)
      if (held.delete(key)) held.set(key, value!)
      return value
    },

    set: (key, value) => {
      held.delete(key)
      held.set(key, value)
      if (held.size > limit) held.delete(held.keys().next().value!)
    }
  }
}
