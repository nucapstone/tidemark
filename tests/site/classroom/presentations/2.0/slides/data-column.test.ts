import { describe, expect, it } from 'vitest'

import { DUE, HELD } from '../../../../../../docs/classroom/presentations/2.0/slides/data-column.ts'
import { figures } from '../../../../common/presentations/figures.ts'

describe('the figures the 2.0 data slide types in', () => {
  it('counts the looks due and held as the exploration report does', () => {
    const counted = /Of the ([\d,]+) times a pass was due .* we fetched hold ([\d,]+),/u
    expect([DUE, HELD]).toStrictEqual(figures('classroom/documents/eda.md', counted))
  })
})
