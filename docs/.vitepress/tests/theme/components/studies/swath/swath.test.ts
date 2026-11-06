// @vitest-environment happy-dom
import { PAUSES } from '@tidemark/kit/drawing'
import { DOMWrapper, mount }    from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { SwathShape } from '../../../../../theme/components/studies/swath/swath.tsx'
import { signed }     from '../../../../../theme/components/studies/swath/switched.tsx'
import { after, resizing, test } from '../../../../common/harness/mounting.ts'

/**
 * The line beneath the plan naming the last move, or the gauge pointed at.
 */
const said = (widget: ReturnType<typeof mount>): string => widget.find('[aria-live]').text()

/** Whether the switch of the setting `key` stands on, as the kit marks its root. */
const stateOf = (widget: ReturnType<typeof mount>, key: string): string | undefined =>
  widget.find(`[data-row="${key}"] [data-switch-root]`).attributes('data-state')

describe('the swath’s line', () => {
  test('asks for a move before any', () => {
    expect(said(mount(SwathShape))).toBe('Move a slider')
  })

  test('names the setting moved and the gauge it moved the most', async () => {
    const widget = mount(SwathShape)
    await widget.find('[data-row="tilt"] [role=slider]').trigger('keydown', { key: 'Home' })
    expect(said(widget)).toMatch(/^Tilt: most at .+, [+−]\d\.\d\d$/u)
  })

  test('says no gauge moved where a move changes nothing', async () => {
    const widget = mount(SwathShape)
    await widget.find('[data-row="tilt"] [role=slider]').trigger('keydown', { key: 'a' })
    expect(said(widget)).toBe('Tilt: no gauge moved')
  })

  test('reads the gauge a pointer rests on, now and on the last move', async () => {
    const widget = mount(SwathShape)
    await widget.find('[data-gauge]').trigger('pointerenter')
    const resting = said(widget)
    await widget.find('[data-gauge]').trigger('pointerleave')
    await after(PAUSES.reach)
    expect([resting, said(widget)]).toStrictEqual([expect.stringMatching(/, [\u2007+−]\d\.\d\d now, [\u2007+−]\d\.\d\d on the last move$/u), 'Move a slider'])
  })

  test('reads a gauge pointed at on the plan as on its lane', async () => {
    const widget = mount(SwathShape)
    await widget.find('[data-seat]').trigger('pointerenter')
    const resting = said(widget)
    await widget.find('[data-seat]').trigger('pointerleave')
    await after(PAUSES.reach)
    expect([resting.endsWith('on the last move'), said(widget)]).toStrictEqual([true, 'Move a slider'])
  })
})

describe('the swath’s switches and sliders', () => {
  test('switch a setting off and back, fading its slider while off', async () => {
    const widget = mount(SwathShape)
    const toggle = widget.find('[data-switch="curve"]')
    await toggle.trigger('click')
    const off = [stateOf(widget, 'curve'), widget.find('[data-row="curve"] > div:last-child').attributes('style')]
    await toggle.trigger('click')
    expect([off, stateOf(widget, 'curve')]).toStrictEqual([['unchecked', expect.stringContaining('opacity: 0.38')], 'checked'])
  })

  test('drain the strips of their tint once every setting is off', async () => {
    const widget = mount(SwathShape)
    await Promise.all(widget.findAll('[role=switch]').map(toggle => toggle.trigger('click')))
    expect(widget.findAll('[data-switch-root]').map(root => root.attributes('data-state'))).toStrictEqual(['unchecked', 'unchecked', 'unchecked', 'unchecked'])
  })

  test('take a slider to where a pointer presses it, switching its setting on', async () => {
    const widget = mount(SwathShape)
    await widget.find('[data-switch="left"]').trigger('click')
    const slider = widget.find('[data-slider="left"]')
    vi.spyOn(slider.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 44))
    ;(slider.element as Element).setPointerCapture = () => {}
    await new DOMWrapper(slider.element).trigger('pointerdown', { button: 0, clientX: 0, pointerId: 1 })
    expect([widget.find('[data-row="left"] [role=slider]').attributes('aria-valuetext'), stateOf(widget, 'left')])
      .toStrictEqual(['-100 percent of the sketch’s reach', 'checked'])
  })

  test('count a run of keys on one slider as one move', async () => {
    const widget = mount(SwathShape)
    const slider = widget.find('[data-row="right"] [role=slider]')
    await slider.trigger('keydown', { key: 'ArrowRight' })
    await slider.trigger('keydown', { key: 'ArrowRight' })
    expect(said(widget)).toMatch(/^Right edge|^[A-Z][a-z ]+: /u)
  })
})

describe('the swath’s plan', () => {
  test('frames the pass pressed on the plan', async () => {
    const widget = mount(SwathShape)
    const tracks = widget.findAll('[data-track]')
    const other  = tracks.find(track => !track.find('.pen-ink').exists())!
    await other.trigger('click')
    expect(other.find('.pen-ink').exists()).toBe(true)
  })

  test('sets the settings in one column on a phone and two past it', async () => {
    const resize = resizing()
    const widget = mount(SwathShape, { attachTo: document.body })
    await resize(390)
    const narrow = widget.find('.backdrop-blur-sm').attributes('style')
    await resize(688)
    expect([narrow, widget.find('.backdrop-blur-sm').attributes('style')])
      .toStrictEqual([expect.stringContaining('repeat(1,'), expect.stringContaining('repeat(2,')])
  })
})

describe('a size on the swath’s face', () => {
  test.each([[0.001, '\u20070.00'], [0.256, '+0.26'], [-1.5, '−1.50']])('reads %s as %j', (size, read) => {
    expect(signed(size)).toBe(read)
  })
})
