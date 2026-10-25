import { describe, expect, it } from 'vitest'

import { closure } from '../../../lib/shared/common/closure.ts'

const links: Readonly<Record<string, readonly string[]>> = {
  a : ['b', 'c'],
  b : ['d'],
  c : ['a'],
  d : [],
  e : ['a']
}

describe('everything one member reaches', () => {
  it('holds the start, and every member reached through any chain of links', () => {
    expect([...closure('a', one => links[one]!)]).toStrictEqual(['a', 'b', 'c', 'd'])
  })

  it('keeps a member reached twice once, so a loop back to the start ends the walk', () => {
    expect(closure('c', one => links[one]!).size).toBe(4)
  })

  it('never follows a link backward, so what leads into the start is left out', () => {
    expect(closure('a', one => links[one]!).has('e')).toBe(false)
  })
})
