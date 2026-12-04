import { describe, expect, it } from 'vitest'

import { closure } from '../../../../docs/.vitepress/lib/shared/common/closure.ts'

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
})
