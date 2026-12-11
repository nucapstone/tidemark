// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { PACE }        from '../../../../../docs/.vitepress/lib/shared/heights/pace.ts'
import * as pass       from '../../../../../docs/.vitepress/lib/shared/heights/pass.ts'
import { HEIGHTS }     from '../../../../../docs/.vitepress/lib/shared/heights/schemas.ts'
import { PassHeights } from '../../../../../docs/.vitepress/theme/components/heights/heights.tsx'
import { test }        from '../../../common/harness/mounting.ts'
import { stepped }     from '../../../common/heights/reading.ts'

describe('the motion of a change', () => {
  test('sets a wait on each cell a change takes away, and on nothing it leaves', async () => {
    const widget = mount(PassHeights)
    const waits  = (): number[] => widget.findAll('path.pass-cell')
      .map(cell => (cell.element as SVGElement).style.transitionDelay).filter(Boolean).map(Number.parseFloat)
    expect(waits()).toStrictEqual([])
    await stepped(widget, 'Radius', 'ArrowLeft')
    const before  = pass.selected(pass.DEFAULTS).within
    const after   = pass.selected({ ...pass.DEFAULTS, radius: pass.DEFAULTS.radius - HEIGHTS.settings.radius.step }).within
    // The ring starts on a sample at the old radius, so that sample's wait is zero and its cell sets none.
    const changed = before.length - after.length - before.filter(sample => sample.distance === pass.DEFAULTS.radius).length
    expect(waits()).toHaveLength(changed)
    expect(Math.max(...waits())).toBeLessThanOrEqual(PACE.ring * 1000)
  })
})
