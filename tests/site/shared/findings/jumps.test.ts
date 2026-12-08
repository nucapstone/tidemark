import { describe, expect, it } from 'vitest'

import * as jumps from '../../../../docs/.vitepress/lib/shared/findings/jumps.ts'

describe('the names the jumps figure sets', () => {
  it.each([
    [null, 'Every gauge'],
    ['no such gauge', 'no such gauge']
  ] as const)('names the station %s as %s', (station, named) => {
    expect(jumps.namedOf(station)).toBe(named)
  })
})
