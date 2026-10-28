// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

import * as palette     from '../../../../../lib/shared/identity/palette.ts'
import { WIDGETS }      from '../../../../../lib/shared/identity/schemas.ts'
import { Series }       from '../../../../../theme/components/identity/series/series.ts'
import { asking, test } from '../../../../common/harness/mounting.ts'

/**
 * How much of the first series' line the full chart shows, from the dash
 * the pen has drawn it to.
 */
const drawn = (widget: VueWrapper): number =>
  1 - Number(widget.find('.tm-series-line').attributes('stroke-dashoffset'))

/**
 * Moves the stopped clock on, then runs every frame the pens asked for, as
 * the browser would once that much time has passed.
 */
async function framed(milliseconds: number): Promise<void> {
  vi.advanceTimersByTime(milliseconds)
  const ticks = vi.mocked(requestAnimationFrame).mock.calls.map(([tick]) => tick)
  vi.mocked(requestAnimationFrame).mockClear()
  ticks.forEach(tick => tick(performance.now()))
  await nextTick()
}

describe('the series widget', () => {
  test('sets a switch for each series in the order a chart takes them, each turned on and named for its hue', () => {
    const widget   = mount(Series)
    const switches = widget.findAll('[data-switch-root]')
    expect(switches.map(one => one.find('.tm-series-name').text()))
      .toStrictEqual(palette.SERIES.map((name, at) => `${at + 1} · ${palette.NAMES[name]}`))
    expect(switches.map(one => one.attributes('data-state'))).toStrictEqual(palette.SERIES.map(() => 'checked'))
  })

  test('draws every line whole, the first starting at the height its two tides give the first hour', () => {
    const widget = mount(Series)
    expect(widget.findAll('.tm-series-line').map(line => line.attributes('stroke-dashoffset')))
      .toStrictEqual(palette.SERIES.map(() => '0'))
    expect(widget.find('.tm-series-line').attributes('d')).toMatch(/^M44 118 L/u)
  })

  test('rules the full chart at every whole meter it spans', () => {
    expect(mount(Series).findAll('.tm-series-height').map(height => height.text()))
      .toStrictEqual(['-2 m', '-1 m', '0 m', '+1 m', '+2 m'])
  })

})

describe('the pen that draws each series’ line', () => {
  test('lifts a line off behind its pen once its switch turns off', async () => {
    const widget = mount(Series)
    await widget.find('[role=switch]').trigger('click')
    expect(widget.find('[data-switch-root]').attributes('data-state')).toBe('unchecked')
    expect(widget.findAll('.tm-series-moving')).toHaveLength(1)
    await framed(WIDGETS.series.lift / 2)
    expect(drawn(widget)).toBeCloseTo(0.5)
    await framed(WIDGETS.series.lift / 2)
    expect(widget.find('.tm-series-line').attributes('visibility')).toBe('hidden')
    expect(widget.findAll('.tm-series-moving')).toHaveLength(0)
  })

  test('sets the pen’s nib at the start of a line it draws on from nothing', async () => {
    const widget = mount(Series)
    await widget.find('[role=switch]').trigger('click')
    await framed(WIDGETS.series.lift)
    await widget.find('[role=switch]').trigger('click')
    const nib = widget.find('.tm-series-nib')
    expect([nib.classes('tm-series-moving'), nib.attributes('cx'), nib.attributes('cy')])
      .toStrictEqual([true, '44', '118'])
  })

  test('takes only the share of its time the part left to move takes, stopping the move it overtakes', async () => {
    const widget = mount(Series)
    await widget.find('[role=switch]').trigger('click')
    await framed(WIDGETS.series.lift / 2)
    await widget.find('[role=switch]').trigger('click')
    await framed(WIDGETS.series.draw / 4)
    expect(drawn(widget)).toBeCloseTo(0.75)
    await framed(WIDGETS.series.draw / 4)
    expect(drawn(widget)).toBe(1)
  })

  test('lands a line at once for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const widget = mount(Series)
    await widget.find('[role=switch]').trigger('click')
    expect(widget.find('.tm-series-line').attributes('visibility')).toBe('hidden')
    expect(widget.findAll('.tm-series-moving')).toHaveLength(0)
  })

})

describe('drawing every line again', () => {
  test('draws every line shown again one after another, in the series order', async () => {
    const widget = mount(Series)
    await widget.findAll('[role=switch]')[1]!.trigger('click')
    await framed(WIDGETS.series.lift)
    await widget.find('button.tm-button').trigger('click')
    expect(widget.findAll('.tm-series-line[visibility=hidden]')).toHaveLength(palette.SERIES.length)
    expect(widget.findAll('.tm-series-moving')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(WIDGETS.series.again)
    expect(widget.findAll('.tm-series-nib').map(nib => nib.classes('tm-series-moving')))
      .toStrictEqual([true, false, true, false, false, false, false])
  })
})
