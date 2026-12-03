import { type UseMemoizeReturn, useMemoize } from '@vueuse/core'
import { describe, expect, it }              from 'vitest'

import { recent } from '../../../../docs/.vitepress/lib/shared/heights/recent.ts'

/**
 * A memo of each key it is asked for that holds two, as `recent` holds them,
 * beside every key it made, in the order it made them.
 */
function holdingTwo(): { made: string[], memo: UseMemoizeReturn<string, [key: string]> } {
  const made: string[] = []
  const memo           = useMemoize((key: string) => {
    made.push(key)
    return key
  }, { cache: recent<string>(2) })
  return { made, memo }
}

describe('the cache of the values read or made most recently', () => {
  it.each([
    { asked: 'abab',   made: 'ab',   name: 'holds each one while two fit' },
    { asked: 'abca',   made: 'abca', name: 'drops the one made longest ago to make room' },
    { asked: 'abacab', made: 'abcb', name: 'keeps one read since, dropping the one read longest ago' }
  ])('$name, holding two and making $made for $asked', ({ asked, made }) => {
    const held = holdingTwo()
    for (const key of asked) held.memo(key)
    expect(held.made.join('')).toBe(made)
  })

  it('makes one again once it is deleted, and every one once they are cleared', () => {
    const held = holdingTwo()
    for (const key of 'ab') held.memo(key)
    held.memo.delete('a')
    for (const key of 'ab') held.memo(key)
    held.memo.clear()
    for (const key of 'ab') held.memo(key)
    expect(held.made.join('')).toBe('abaab')
  })

  it('reads no value for a key it does not hold, and holds none for that key once read', () => {
    const held = recent<string>(2)
    expect(held.get('a')).toBeUndefined()
    expect(held.has('a')).toBe(false)
  })
})
