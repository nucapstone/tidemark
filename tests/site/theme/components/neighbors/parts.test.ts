import { describe, expect, it } from 'vitest'

import { STATIONS } from '../../../../../docs/.vitepress/lib/shared/neighbors/neighbors.ts'
import { paintOf }  from '../../../../../docs/.vitepress/theme/components/neighbors/parts.tsx'

describe('the paint of each gauge set beside a neighbor', () => {
  it('gives every gauge a series hue of its own', () => {
    const fills = STATIONS.map(station => paintOf(station).fill)
    expect(new Set(fills).size).toBe(STATIONS.length)
  })
})
