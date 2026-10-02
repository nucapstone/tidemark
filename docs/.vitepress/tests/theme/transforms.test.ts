import { describe, expect, it } from 'vitest'

import { WRITTEN, foldedIn } from '../common/sheet/written.ts'

describe('the moves the sheets set', () => {
  // The build reads every sheet through lightningcss, which keeps only the transform of such a rule,
  // so a key's name centered by the translate stands half a row below its mark once built.
  it('moves nothing through both a translate and a transform in one rule', () => {
    expect(WRITTEN.flatMap(sheet => foldedIn(sheet.css).map(rule => `${sheet.name}: ${rule}`))).toStrictEqual([])
  })

  it('finds a rule setting a translate beside a transform, at any depth of nesting', () => {
    expect(foldedIn('.a { top: 0; translate: 0 -50%; transform: none; } .b { translate: 1px; } '
                  + '.c { &:hover { transform: none; translate: 2px; } }'))
      .toStrictEqual(['.a', '&:hover'])
  })
})
