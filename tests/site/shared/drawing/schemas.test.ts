import values                   from '@tidemark/kit/manifest.json' with { type: 'json' }
import { describe, expect, it } from 'vitest'

import { CHART } from '../../../../docs/.vitepress/lib/shared/drawing/schemas.ts'

describe('the chart’s key', () => {
  it('lifts the chart key clear of the rail the plate draws at its foot, at every width', () => {
    expect(Number(values.properties['chart-key'].replace(/%$/u, ''))).toBeGreaterThan(100 * CHART.inset / CHART.height)
  })
})
