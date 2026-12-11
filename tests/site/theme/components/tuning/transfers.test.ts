// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as tuning            from '../../../../../docs/.vitepress/lib/shared/tuning/transfers.ts'
import { TransferPanels }     from '../../../../../docs/.vitepress/theme/components/tuning/transfers.tsx'
import { resizing, test }     from '../../../common/harness/mounting.ts'

describe('the tuning figure', () => {
  test('draws one panel per transfer, named as the page names it, with a point at each radius it reads', () => {
    const widget = mount(TransferPanels)
    for (const transfer of tuning.TRANSFERS) {
      const panel = widget.find(`[data-transfer=${transfer}]`)
      expect(panel.find('text').text()).toBe(tuning.NAMES[transfer])
      expect(panel.findAll('circle:not([data-part])')).toHaveLength(tuning.bestsOf(transfer).length)
    }
  })

  test('rings the picked setting on its own transfer’s panel alone, and reads its score out', () => {
    const widget = mount(TransferPanels)
    expect(widget.findAll('[data-part=pick]')).toHaveLength(1)
    expect(widget.find(`[data-transfer=${tuning.PICK.transfer}] [data-part=pick]`).exists()).toBe(true)
    expect(widget.find('[data-part=readout]').text()).toBe(`Pick ${tuning.PICK.rms.toFixed(1)} cm, margin ${tuning.PICK.margin.toFixed(1)} cm`)
  })

  test('stacks the panels on a phone at the column’s width', async () => {
    const resize = resizing()
    const narrow = mount(TransferPanels, { attachTo: document.body })
    await resize(342)
    const [, , width, height] = narrow.find('[data-part=panels]').attributes('viewBox')!.split(' ').map(Number)
    expect(width).toBe(342)
    expect(height).toBeGreaterThan(3 * 150)
  })
})
