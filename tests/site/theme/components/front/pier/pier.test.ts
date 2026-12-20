// @vitest-environment happy-dom
import { PAUSES }               from '@tidemark/kit/drawing'
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { h }                    from 'vue'

import { layoutOf }                                           from '../../../../../../docs/.vitepress/lib/shared/front/pier/layout.ts'
import * as pier                                              from '../../../../../../docs/.vitepress/lib/shared/front/pier/passes.ts'
import { Pier }                                               from '../../../../../../docs/.vitepress/theme/components/front/pier/pier.tsx'
import { after, asking, holding, overfineOn, resizing, test } from '../../../../common/harness/mounting.ts'

describe('Portland at Maine State Pier', () => {
  test('places the comparison before the data overview and scopes each gradient and clip to its figure', () => {
    const widget = mount({
      render: () => h('div', [
        h(Pier, null, { default: () => h('a', { href: '/data/' }, 'Data overview') }),
        h(Pier)
      ])
    })
    const [first, other] = widget.findAllComponents(Pier)
    const ids = first!.findAll('defs [id]').map(node => node.attributes('id'))
    expect(first!.get('figure + a').attributes('href')).toBe('/data/')
    expect(first!.text()).toContain('Portland · NOAA 8418150')
    expect(other!.findAll('defs [id]').some(node => ids.includes(node.attributes('id')))).toBe(false)
    expect(ids).toHaveLength(4)
  })

  test.for([
    [342, 2, 2, 3], [510, 2, 2, 5], [688, 3, 8, 5], [1100, 3, 8, 5]
  ] as const)('fits the station, the phase labels, and the pairs at %i pixels', async ([width, piles, braces, ticks]) => {
    const resize = resizing()
    const widget = mount(Pier)
    await resize(width)
    const layout = layoutOf(width)
    const plot   = widget.get('[role=slider] svg')
    expect(plot.findAll('.fill-pier-wet')).toHaveLength(piles)
    expect(plot.findAll('.fill-pier-brace')).toHaveLength(braces)
    expect(plot.findAll('text').filter(label => /^(?:LOW|HIGH|FLOOD|EBB)/u.test(label.text()))).toHaveLength(ticks)
    expect(plot.findAll('circle.transform-fill.fill-pier-dot').map(dot =>
      [Number(dot.attributes('cx')), Number(dot.attributes('cy'))])).toStrictEqual(layout.dots)
    expect(plot.get('[stroke-dasharray]').attributes('d')).toContain(` ${layout.y(0)} H`)
    expect(plot.findAll('ellipse.pier-wake')).toHaveLength(2 * pier.PLACED.length)
    expect(plot.findAll('[class*="animate-pier-high"]')).toHaveLength(pier.BANDS[3]!.count)
    expect(overfineOn(widget)).toStrictEqual([])
  })
})

describe('the four elevation bands', () => {
  test('gives each band its own spread, with the same median line on all four', () => {
    const widget = mount(Pier)
    const bars   = widget.findAll('button[aria-pressed]')
    expect(bars.map(bar => bar.get('.pier-spine').attributes('style')))
      .toStrictEqual(Array.from({ length: 4 }, () => expect.stringContaining('64.167%')))
    expect(bars.map(bar => bar.get('.pier-mad').element.getAttribute('style')))
      .toStrictEqual(['41.667%', '31.667%', '34.167%', '36.667%'].map(width => expect.stringContaining(width)))
    expect(bars.map(bar => bar.attributes('aria-label'))).toStrictEqual([
      '−2 to −1 m, 21 passes, median +9.1 cm, median absolute deviation 2.5 cm',
      '−1 to 0 m, 23 passes, median +7.7 cm, median absolute deviation 1.9 cm',
      '0 to +1 m, 20 passes, median +7.4 cm, median absolute deviation 2.1 cm',
      '+1 to +2.5 m, 20 passes, median +6.0 cm, median absolute deviation 2.2 cm'
    ])
  })

  test('holds locally, plays, previews after intent, pins a band, and releases it', async () => {
    const widget = mount(Pier)
    const toggle = widget.get('button')
    const band   = widget.get('[aria-pressed]')
    await toggle.trigger('click')
    expect(toggle.text()).toBe('Play')
    expect(widget.get('figure').classes()).toContain('pier-held')
    await toggle.trigger('click')
    expect(toggle.text()).toBe('Hold')
    await band.trigger('mouseenter')
    await band.trigger('mouseleave')
    await after(PAUSES.hold)
    expect(widget.find('.pier-wake').exists()).toBe(true)
    await band.trigger('mouseenter')
    await after(PAUSES.hold)
    expect(widget.find('.pier-wake').exists()).toBe(false)
    expect(band.attributes('aria-pressed')).toBe('false')
    await band.trigger('click')
    await band.trigger('mouseleave')
    expect(band.attributes('aria-pressed')).toBe('true')
    expect(toggle.text()).toBe('Resume')
    await band.trigger('click')
    expect(widget.find('.pier-wake').exists()).toBe(true)
  })
})

describe('inspecting a Portland pass', () => {
  test('selects a pass at its scaled pointer position, then steps by gauge height and returns to the tide', async () => {
    const resize = resizing()
    const widget = mount(Pier)
    await resize(342)
    const group  = widget.get('[role=slider]')
    const layout = layoutOf(342)
    vi.spyOn(group.element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({
      height: (layout.foot + 28) * 2, width: layout.across * 2, x: 5, y: 10
    }))
    const [x, y] = layout.dots[10]!
    await group.trigger('pointerdown', { button: 0, clientX: 5 + 2 * x, clientY: 10 + 2 * y })
    await group.trigger('pointerup')
    expect(group.attributes('aria-valuenow')).toBe('10')
    expect(widget.findAll('[aria-live] span').map(part => part.text())).toStrictEqual(pier.readoutOf(pier.PLACED[10]!.trace))
    await group.trigger('keydown', { key: 'ArrowUp' })
    expect(group.attributes('aria-valuenow')).toBe('11')
    await group.trigger('keydown', { key: 'End' })
    expect(group.attributes('aria-valuetext')).toContain('2024-01-13')
    expect(widget.get('[aria-live]').text()).toContain('NOAA +2.37 m')
    expect(widget.findAll('button[aria-pressed]')[3]!.attributes('aria-pressed')).toBe('true')
    await group.trigger('keydown', { key: 'Home' })
    expect(group.attributes('aria-valuetext')).toContain('2023-10-02')
    await widget.get('button').trigger('click')
    expect(widget.findAll('[aria-pressed=true]')).toHaveLength(0)
    expect(widget.get('button').text()).toBe('Hold')
  })

  test('keeps the full plot and selection controls with reduced motion or the site paused', async () => {
    const widget = mount(Pier)
    await holding()
    expect(widget.get('figure').classes()).toContain('pier-held')
    await asking('reduce')
    await holding(false)
    const toggle = widget.get('button')
    expect(toggle.attributes('disabled')).toBeDefined()
    expect(widget.findAll('circle.transform-fill.fill-pier-dot')).toHaveLength(pier.PLACED.length)
    await widget.get('[role=slider]').trigger('keydown', { key: 'End' })
    expect(toggle.text()).toBe('Reset')
    expect(toggle.attributes('disabled')).toBeUndefined()
    await toggle.trigger('click')
    expect(widget.findAll('[aria-pressed=true]')).toHaveLength(0)
  })
})
