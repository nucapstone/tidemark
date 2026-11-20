import { describe, expect, it } from 'vitest'

import { foldedIn } from './written.ts'

describe('the rules a sheet folds a translate into', () => {
  it('finds a rule setting a translate beside a transform, at any depth of nesting', () => {
    expect(foldedIn('.a { top: 0; translate: 0 -50%; transform: none; } .b { translate: 1px; } '
                  + '.c { &:hover { transform: none; translate: 2px; } }'))
      .toStrictEqual(['.a', '&:hover'])
  })
})
