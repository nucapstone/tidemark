// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { PACE }                     from '../../../../../docs/.vitepress/lib/shared/heights/pace.ts'
import * as pass                    from '../../../../../docs/.vitepress/lib/shared/heights/pass.ts'
import { PassHeights }              from '../../../../../docs/.vitepress/theme/components/heights/heights.tsx'
import { optionsIn, pick }          from '../../../common/harness/controls.ts'
import { FRAME, after, test }       from '../../../common/harness/mounting.ts'
import { meters, readOf, reducing } from '../../../common/heights/reading.ts'

describe('the readout’s figure', () => {
  test.override({ frame: 'clocked' })

  test('glides to the clipped height, held busy for a screen reader until it lands', async () => {
    const widget = mount(PassHeights)
    const busy   = (): string | undefined => widget.get('[aria-busy]').attributes('aria-busy')
    await pick(optionsIn(widget)[1]!)
    await reducing()
    await after(PACE.clip * 500)
    const midway = busy()
    await after(PACE.clip * 1000 + FRAME)
    const height = pass.reductionOf({ ...pass.DEFAULTS, reduction: 'clipped' }).height
    expect([midway, busy(), readOf(widget)[0]]).toStrictEqual(['true', 'false', meters(height)])
  })
})
