// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as tuning        from '../../../../../docs/.vitepress/lib/shared/tuning/transfers.ts'
import { TransferPanels } from '../../../../../docs/.vitepress/theme/components/tuning/transfers.tsx'
import { resizing, test } from '../../../common/harness/mounting.ts'

describe('the tuning figure', () => {
  test('draws every shipped setting as a strand between its reach root and its score', () => {
    const widget = mount(TransferPanels)
    expect(widget.findAll('[data-strand]')).toHaveLength(tuning.STRANDS.length)
    expect(widget.findAll('[data-root]')).toHaveLength(tuning.RADII_KM.length)
    expect(widget.findAll('[data-cell]')).toHaveLength(tuning.CELLS)
  })

  test('marks both the best and picked settings and leads with the plain-language headline', () => {
    const widget = mount(TransferPanels)
    expect(widget.findAll('[data-part=best]')).toHaveLength(1)
    expect(widget.findAll('[data-part=pick]')).toHaveLength(1)
    expect(widget.find('[data-role=kept]').attributes('data-radius')).toBe(String(tuning.PICK_KM))
    expect(widget.find('[data-part=headline]').text()).toContain(`${tuning.PICK_KM} km`)
  })

  test('adapts its viewBox and mobile labels to a narrow phone column', async () => {
    const resize = resizing()
    const narrow = mount(TransferPanels, { attachTo: document.body })
    await resize(342)
    const [, , width, height] = narrow.find('[data-part=panels]').attributes('viewBox')!.split(' ').map(Number)
    expect(width).toBe(342)
    expect(height).toBeGreaterThan(300)
    expect(narrow.text()).toContain(`1/${tuning.CELLS} reach`)
  })
})
