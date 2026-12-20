// @vitest-environment happy-dom
import { PAUSES }                    from '@tidemark/kit/drawing'
import { mount }                     from '@vue/test-utils'
import { describe, expect, vi }      from 'vitest'
import { createSSRApp, h, nextTick } from 'vue'
import { renderToString }            from 'vue/server-renderer'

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
    expect(overfineOn(widget)).toStrictEqual([])
  })
})

describe('the tide at Maine State Pier', () => {
  test('fades every dot with its returning ripple in exact reverse gauge order', () => {
    const plot = mount(Pier).get('[role=slider] svg')
    const dots = plot.findAll('circle.transform-fill.fill-pier-dot')
    const ebb  = dots.map(({ element }, i) => {
      const group = element.parentElement!
      expect(group.classList.contains('motion-safe:pier-reading')).toBe(true)
      const rise = Number(group.style.getPropertyValue('--tm-pier-rise'))
      const fade = Number(group.style.getPropertyValue('--tm-pier-ebb'))
      expect([rise, fade]).toStrictEqual([pier.PLACED[i]!.rise, pier.PLACED[i]!.ebb])
      return { fade, i }
    })
    expect(ebb.toSorted((a, b) => a.fade - b.fade).map(dot => dot.i)).toStrictEqual(pier.PLACED.map((_, i) => i).toReversed())
  })

  test('hydrates the playing figure before applying reduced motion and disabling Reset', async () => {
    const container = document.createElement('div')
    container.innerHTML = await renderToString(h(Pier))
    const button = container.querySelector('button')!
    expect(button.textContent).toBe('Hold')
    expect(button.disabled).toBe(false)
    await asking('reduce')
    const warn  = vi.spyOn(console, 'warn')
    const error = vi.spyOn(console, 'error')
    const app   = createSSRApp(Pier)
    app.mount(container)
    try {
      await nextTick()
      expect(warn).not.toHaveBeenCalled()
      expect(error).not.toHaveBeenCalled()
      expect(container.querySelector('button')).toBe(button)
      expect(button.textContent).toBe('Reset')
      expect(button.disabled).toBe(true)
    } finally {
      app.unmount()
    }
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
  })

  test.for([
    [342, ''], [688, ' MAD']
  ] as const)('names all four bands from their visible readings at %i pixels', async ([width, mad]) => {
    const resize = resizing()
    const widget = mount(Pier)
    await resize(width)
    const bars = widget.findAll('button[aria-pressed]')
    expect(bars.map(bar => {
      expect(bar.attributes('aria-label')).toBeUndefined()
      expect(bar.attributes('aria-labelledby')).toBeUndefined()
      expect(bar.attributes('aria-description')).toContain('median absolute deviation')
      return bar.findAll(':scope > span:not([aria-hidden]) > span').map(part => part.text())
    })).toStrictEqual([
      ['−2 to −1 m', '+9.1 cm', '21 passes', `±2.5 cm${mad}`],
      ['−1 to 0 m', '+7.7 cm', '23 passes', `±1.9 cm${mad}`],
      ['0 to +1 m', '+7.4 cm', '20 passes', `±2.1 cm${mad}`],
      ['+1 to +2.5 m', '+6.0 cm', '20 passes', `±2.2 cm${mad}`]
    ])
  })
})

describe('a held tide', () => {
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
    expect(widget.get('[role=slider] .invisible').find('.pier-wake').exists()).toBe(true)
    expect(band.attributes('aria-pressed')).toBe('false')
    await band.trigger('click')
    await band.trigger('mouseleave')
    expect(band.attributes('aria-pressed')).toBe('true')
    expect(toggle.text()).toBe('Resume')
    await band.trigger('click')
    expect(widget.find('.pier-wake').exists()).toBe(true)
  })

  test('keeps the same paused animations throughout a band preview and on exit', async () => {
    const widget = mount(Pier)
    const band   = widget.get('[aria-pressed]')
    await widget.get('button').trigger('click')
    const running = (): Element[] => widget.findAll('[class*="animate-pier-"], [class*="pier-reading"]').map(node => node.element)
    const held    = running()
    expect(held.length).toBeGreaterThan(pier.PLACED.length)
    await band.trigger('mouseenter')
    await after(PAUSES.hold)
    expect(widget.get('figure').classes()).toContain('pier-held')
    expect(widget.findAll('[role=slider] svg')).toHaveLength(2)
    expect(running()).toHaveLength(held.length)
    expect(running().every((node, i) => node === held[i])).toBe(true)
    await band.trigger('mouseleave')
    expect(widget.find('[role=slider] .invisible').exists()).toBe(false)
    expect(widget.get('button').text()).toBe('Play')
    expect(running()).toHaveLength(held.length)
    expect(running().every((node, i) => node === held[i])).toBe(true)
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
    const click = { button: 0, clientX: 5 + 2 * x, clientY: 10 + 2 * y, isPrimary: true, pointerType: 'mouse' }
    await group.trigger('pointerdown', click)
    expect(widget.get('button').text()).toBe('Hold')
    await group.trigger('pointerup', click)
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
})

describe('touching the plot', () => {
  test('ignores the timber pier, margins, and scroll gestures while accepting a touch tap on the plot', async () => {
    const resize = resizing()
    const widget = mount(Pier)
    await resize(390)
    const group  = widget.get('[role=slider]')
    const layout = layoutOf(390)
    vi.spyOn(group.element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({
      height: layout.foot + 28, width: layout.across
    }))
    const [clientX, clientY] = layout.dots[20]!
    const touch = (type: string, change: PointerEventInit = {}): void => {
      group.element.dispatchEvent(new PointerEvent(type, {
        button: 0, clientX, clientY, isPrimary: true, pointerId: 1, pointerType: 'touch', ...change
      }))
    }
    for (const change of [
      { clientX: layout.pier }, { clientX: layout.right + 1 }, { clientY: layout.top - 1 },
      { clientY: layout.foot + 1 }, { button: 2 }, { isPrimary: false }
    ]) {
      touch('pointerdown', change)
      touch('pointerup', change)
    }
    for (const event of ['pointermove', 'pointercancel', 'pointerleave']) {
      touch('pointerdown')
      touch(event, { clientY: clientY - 40 })
      touch('pointerup')
    }
    touch('pointerdown')
    touch('pointerup', { pointerId: 2 })
    touch('pointerdown')
    touch('pointerup', { clientY: clientY - 40 })
    await nextTick()
    expect(widget.get('button').text()).toBe('Hold')
    expect(widget.find('[aria-live] span').exists()).toBe(false)
    touch('pointerdown')
    touch('pointermove', { clientY: clientY + 2 })
    touch('pointerup')
    await nextTick()
    expect(group.attributes('aria-valuenow')).toBe('20')
  })
})

describe('motion preferences', () => {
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
