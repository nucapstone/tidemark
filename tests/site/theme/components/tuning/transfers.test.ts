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

  test('adapts its viewBox, callouts, and labels across phone, mid, and wide columns', async () => {
    const resize = resizing()
    const widget = mount(TransferPanels, { attachTo: document.body })
    await resize(342)
    const [, , narrowW, narrowH] = widget.find('[data-part=panels]').attributes('viewBox')!.split(' ').map(Number)
    expect(narrowW).toBe(342)
    expect(narrowH).toBeGreaterThan(300)
    expect(widget.text()).toContain(`1/${tuning.CELLS} reach`)

    // Mid-wide column (520–635 px): wide rulers, stacked two-row Best/Kept callouts to prevent overlap.
    await resize(560)
    expect(widget.text()).toContain(`1/${tuning.CELLS} of ${tuning.PLAIN_LIMIT_KM} km plain limit`)
    expect(widget.text()).toContain(`Best ${tuning.PICK.best.toFixed(2)}`)
    expect(widget.text()).toContain(`Kept ${tuning.PICK.rms.toFixed(2)}`)

    await resize(1024)
    const [, , fullW, fullH] = widget.find('[data-part=panels]').attributes('viewBox')!.split(' ').map(Number)
    expect(fullW).toBe(1024)
    expect(fullH).toBeGreaterThan(narrowH!)
    expect(widget.text()).toContain(`Best · ${tuning.PICK.best.toFixed(2)}`)
  })
})

describe('the tuning figure’s pointer interaction', () => {
  test('highlights strands for the nearest radius root on pointermove/pointerdown and resets outside or on leave', async () => {
    const widget = mount(TransferPanels, { attachTo: document.body })
    const svg    = widget.find('[data-part=panels]')
    const [, , width, height] = svg.attributes('viewBox')!.split(' ').map(Number)
    const element = svg.element as unknown as SVGSVGElement
    Object.defineProperty(element, 'viewBox', { configurable: true, value: { baseVal: { height, width } } })
    element.getBoundingClientRect = () => ({ height, left: 0, top: 0, width }) as DOMRect

    const root10 = Number(widget.find('[data-root="10"]').attributes('cx'))
    const rootY  = Number(widget.find('[data-root="10"]').attributes('cy'))
    await svg.trigger('pointermove', { clientX: root10, clientY: rootY - 40 })
    expect(widget.findAll('[data-strand][data-radius="10"]').every(one => one.classes().includes('opacity-100'))).toBe(true)
    expect(widget.findAll('[data-strand][data-radius="5"]').every(one => one.classes().includes('opacity-10'))).toBe(true)
    expect(widget.findAll('circle.stroked-ink\\/24')).toHaveLength(1)

    // Holding the 5 km kept root renders the larger kept halo and lights kept strands.
    const root5 = Number(widget.find('[data-root="5"]').attributes('cx'))
    await svg.trigger('pointerdown', { clientX: root5, clientY: rootY - 40 })
    expect(widget.findAll('[data-strand][data-radius="5"]').every(one => one.classes().includes('opacity-100'))).toBe(true)
    expect(widget.findAll('[data-strand][data-radius="10"]').every(one => one.classes().includes('opacity-10'))).toBe(true)
    expect(widget.findAll('circle.stroked-ink\\/24')).toHaveLength(1)

    // Moving outside the vertical plot bounds clears the held root.
    await svg.trigger('pointermove', { clientX: root10, clientY: 10 })
    expect(widget.findAll('circle.stroked-ink\\/24')).toHaveLength(0)
    expect(widget.findAll('[data-strand].opacity-10')).toHaveLength(0)

    // Re-highlight and clear via pointerleave.
    await svg.trigger('pointermove', { clientX: root10, clientY: rootY - 40 })
    expect(widget.findAll('circle.stroked-ink\\/24')).toHaveLength(1)
    await svg.trigger('pointerleave')
    expect(widget.findAll('circle.stroked-ink\\/24')).toHaveLength(0)
  })
})
