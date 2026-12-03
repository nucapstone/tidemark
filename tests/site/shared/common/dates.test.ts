import { describe, expect, it } from 'vitest'

import * as dates from '../../../../docs/.vitepress/lib/shared/common/dates.ts'

describe('the weekdays', () => {
  it('head the columns with each weekday’s initial from Sunday', () => {
    expect(dates.WEEKDAYS).toStrictEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
  })
})
