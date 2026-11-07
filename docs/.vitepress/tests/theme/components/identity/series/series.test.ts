// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

import * as palette                 from '../../../../../lib/shared/identity/palette.ts'
import { WIDGETS }                  from '../../../../../lib/shared/identity/schemas.ts'
import { Series }                   from '../../../../../theme/components/identity/series/series.tsx'
import { asking, overfineOn, test } from '../../../../common/harness/mounting.ts'

/**
 * How much of the first series' line the full chart shows, from the dash
 * the pen has drawn it to.
 */
const drawn = (widget: VueWrapper): number =>
  1 - Number(widget.find('path[stroke-dasharray]').attributes('stroke-dashoffset'))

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
    expect(switches.map(one => one.find('[data-switch-label] > span').text()))
      .toStrictEqual(palette.SERIES.map((name, at) => `${at + 1} · ${palette.NAMES[name]}`))
    expect(switches.map(one => one.attributes('data-state'))).toStrictEqual(palette.SERIES.map(() => 'checked'))
  })

  test('draws every line whole, the first starting at the height its two tides give the first hour', () => {
    const widget = mount(Series)
    expect(widget.findAll('path[stroke-dasharray]').map(line => line.attributes('stroke-dashoffset')))
      .toStrictEqual(palette.SERIES.map(() => '0'))
    expect(widget.find('path[stroke-dasharray]').attributes('d')).toMatch(/^M44 118 L/u)
  })

  test('rules the full chart at every whole meter it spans', () => {
    expect(mount(Series).findAll('svg[role=img] text').map(height => height.text()))
      .toStrictEqual(['-2 m', '-1 m', '0 m', '+1 m', '+2 m'])
  })

  test('stands each pen’s nib at the far end of the line it has drawn whole', () => {
    const widget = mount(Series)
    const ends   = widget.findAll('path[stroke-dasharray]').map(line => line.attributes('d')!.split(/[\sLM]+/u).slice(-2))
    widget.findAll('circle').forEach((nib, at) => {
      expect(Number(nib.attributes('cx'))).toBeCloseTo(Number(ends[at]![0]), 1)
      expect(Number(nib.attributes('cy'))).toBeCloseTo(Number(ends[at]![1]), 1)
    })
  })
})

describe('the pen that draws each series’ line', () => {
  test('lifts a line off behind its pen once its switch turns off', async () => {
    const widget = mount(Series)
    await widget.find('[role=switch]').trigger('click')
    expect(widget.find('[data-switch-root]').attributes('data-state')).toBe('unchecked')
    expect(widget.findAll('circle.opacity-100')).toHaveLength(1)
    await framed(WIDGETS.series.lift / 2)
    expect(drawn(widget)).toBeCloseTo(0.5)
    await framed(WIDGETS.series.lift / 2)
    expect(widget.find('path[stroke-dasharray]').attributes('visibility')).toBe('hidden')
    expect(widget.findAll('circle.opacity-100')).toHaveLength(0)
  })

  test('sets the pen’s nib at the start of a line it draws on from nothing', async () => {
    const widget = mount(Series)
    await widget.find('[role=switch]').trigger('click')
    await framed(WIDGETS.series.lift)
    await widget.find('[role=switch]').trigger('click')
    const nib = widget.find('circle')
    expect([nib.classes('opacity-100'), nib.attributes('cx'), nib.attributes('cy')])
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
    expect(widget.find('path[stroke-dasharray]').attributes('visibility')).toBe('hidden')
    expect(widget.findAll('circle.opacity-100')).toHaveLength(0)
  })

})

describe('the nib partway along a line', () => {
  test('stands the nib on the line between two of its points while the pen is partway', async () => {
    const widget = mount(Series)
    await widget.find('[role=switch]').trigger('click')
    await framed(WIDGETS.series.lift / 2)
    const xs = widget.find('path[stroke-dasharray]').attributes('d')!.split(/[ML]/u).slice(1).map(point => Number(point.split(' ')[0]))
    expect(xs).not.toContain(Number(widget.find('circle').attributes('cx')))
  })
})

describe('the nib partway along a line', () => {
  test('writes no coordinate past the places a drawing rounds to while the pen is partway', async () => {
    const widget = mount(Series)
    await widget.find('[role=switch]').trigger('click')
    await framed(WIDGETS.series.lift / 2)
    expect(overfineOn(widget)).toStrictEqual([])
  })
})

describe('drawing every line again', () => {
  test('draws every line shown again one after another, in the series order', async () => {
    const widget = mount(Series)
    await widget.findAll('[role=switch]')[1]!.trigger('click')
    await framed(WIDGETS.series.lift)
    await widget.find('button.tm-button').trigger('click')
    expect(widget.findAll('path[stroke-dasharray][visibility=hidden]')).toHaveLength(palette.SERIES.length)
    expect(widget.findAll('circle.opacity-100')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(WIDGETS.series.again)
    expect(widget.findAll('circle').map(nib => nib.classes('opacity-100')))
      .toStrictEqual([true, false, true, false, false, false, false])
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(mount(Series))).toStrictEqual([])
  })
})
