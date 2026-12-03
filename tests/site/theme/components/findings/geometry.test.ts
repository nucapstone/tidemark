import { describe, expect, test } from 'vitest'

import * as gauges    from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import * as found     from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { geometryOf } from '../../../../../docs/.vitepress/theme/components/findings/geometry.ts'

/**
 * The gauge the figures open on, its passes moved to sit `spread` cm either
 * side of its usual residual, and its first pass at `residual` cm.
 */
function spreadOf(spread: number, residual = 0): { one: gauges.Traced, trace: found.Trace } {
  const opened = gauges.tracedOf(found.OPENS_AT)
  const passes = opened.passes.map((trace, index) =>
    ({ ...trace, residual: opened.usual + (index % 2 === 0 ? spread : -spread) }))
  const one    = { ...opened, passes }
  return { one, trace: { ...passes[0]!, height: passes[0]!.level + residual, residual } }
}

describe('the loupe a gauge sets on its staff', () => {
  test.each([
    { half: 8,  spread: 2,  step: 2  },
    { half: 14, spread: 9,  step: 5  },
    { half: 36, spread: 31, step: 10 }
  ])('spans $half cm with marks every $step cm where the passes sit $spread cm from the usual', ({ half, spread, step }) => {
    const { one, trace } = spreadOf(spread)
    const placed = geometryOf(one, trace, 600)
    expect([placed.half, placed.step]).toStrictEqual([half, step])
  })

  test.each([
    { residual: 30,  signs: [1, 1],  stands: 'between the two lines' },
    { residual: 0.2, signs: [-1, 1], stands: 'above both lines' }
  ])('sets the residual’s number $stands at $residual cm', ({ residual, signs }) => {
    const { one, trace } = spreadOf(2, residual)
    const placed = geometryOf(one, trace, 600)
    const lines  = [placed.yl(placed.swot), placed.yl(placed.gauge)]
    expect([placed.number - Math.min(...lines), Math.max(...lines) - placed.number].map(Math.sign)).toStrictEqual(signs)
  })
})
