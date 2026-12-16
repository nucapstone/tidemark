// @vitest-environment happy-dom
import { PAUSES }           from '@tidemark/kit/drawing'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as compared             from '../../../../../docs/.vitepress/lib/shared/comparison/gauges.ts'
import * as passes               from '../../../../../docs/.vitepress/lib/shared/comparison/passes.ts'
import { PassesNeeded }          from '../../../../../docs/.vitepress/theme/components/comparison/comparison.tsx'
import { after, resizing, test } from '../../../common/harness/mounting.ts'

/**
 * A target other than the one the figure opens on.
 */
const OTHER = passes.TARGET_LIST.find(one => one.station !== passes.OPENS_ON.station)!

describe('the passes each target needs', () => {
  test('draws one column for each target, and opens on the target holding the most passes', () => {
    const widget = mount(PassesNeeded)
    expect(widget.findAll('[data-part=column]')).toHaveLength(passes.TARGET_LIST.length)
    expect(widget.findAll('svg[role=group]')[0]!.findAll('[data-station]').map(each => each.attributes('data-station')))
      .toStrictEqual(passes.TARGET_LIST.map(one => one.station))
    expect(widget.text()).toContain(passes.OPENS_ON.label)
    expect(widget.findAll('[data-part=bead]').length).toBeGreaterThan(0)
    expect(widget.find('[data-part=time]').exists()).toBe(true)
  })

  test.each([
    ['column', 0],
    ['pin', 1]
  ])('picks a target on a press on its %s and writes it to the address', async (_, chart) => {
    const widget = mount(PassesNeeded)
    await widget.findAll('svg[role=group]')[chart]!.find(`[data-station="${OTHER.station}"]`).trigger('click')
    expect(new URLSearchParams(location.search).get('gauge')).toBe(OTHER.station)
    expect(widget.find('[data-part=time]').attributes('aria-label')).toContain(OTHER.label)
  })

  test.each(['Enter', ' '])('picks a target on the %j key', async key => {
    const widget = mount(PassesNeeded)
    await widget.findAll('svg[role=group]')[0]!.find(`[data-station="${OTHER.station}"]`).trigger('keydown', { key })
    expect(widget.find('[data-part=time]').attributes('aria-label')).toContain(OTHER.label)
  })

  test('opens on the target the address names', async () => {
    window.history.replaceState(null, '', `/?gauge=${OTHER.station}`)
    const widget = mount(PassesNeeded)
    await widget.vm.$nextTick()
    expect(widget.find('[data-part=time]').attributes('aria-label')).toContain(OTHER.label)
  })

  test('regrows the columns to the goal a pill picks', async () => {
    const widget = mount(PassesNeeded)
    const label  = (): string[] => widget.findAll('svg[role=group]')[0]!.findAll('[data-station] desc').map(each => each.text())
    const first  = label()
    const radio  = widget.findAll('[role=radiogroup][aria-label=Goal] input[type=radio]')[0]!
    await radio.trigger('click')
    expect(label().map(words => words.split(': ')[0])).toStrictEqual(passes.TARGET_LIST.map(each => each.label))
    expect(label()).not.toStrictEqual(first)
  })
})

describe('what the columns and orderings draw at the opening goal', () => {
  test('draws each column to its count, a tick where it holds, and a hatch where it never settles', () => {
    const chart = mount(PassesNeeded).findAll('svg[role=group]')[0]!
    const drawn = passes.TARGET_LIST.map(each => {
      const column = chart.find(`[data-station="${each.station}"]`)
      return [column.find('desc').text(), String(column.find('[data-part=column]').attributes('fill')).startsWith('url('), column.find('[data-part=tick]').exists()]
    })
    expect(drawn).toStrictEqual(passes.TARGET_LIST.map(each => [
      `${each.label}: ${[`not inside after ${each.at} passes`, `${each.needed(passes.GOAL)} passes`][Number(each.needed(passes.GOAL) !== null)]}`,
      each.needed(passes.GOAL) === null,
      each.held(passes.GOAL) !== null
    ]))
  })

  test('draws a bead for each ordering that settles, and the rule at the count time order settles at', () => {
    const widget  = mount(PassesNeeded)
    const settles = passes.OPENS_ON.settles(passes.GOAL)
    expect([widget.findAll('[data-part=bead]').length, widget.find('[data-part=rule]').exists(), widget.text().includes('None hold')])
      .toStrictEqual([settles.filter(at => at !== null).length, passes.OPENS_ON.needed(passes.GOAL) !== null, settles.every(at => at === null)])
  })
})

describe('the name under each column', () => {
  test.for([
    ['full', 688],
    ['short', 358],
    ['tight', 300]
  ] as const)('runs each target’s %s name in a column %i wide', async ([form, width]) => {
    const resize = resizing()
    const widget = mount(PassesNeeded)
    await resize(width)
    const words = widget.findAll('svg[role=group]')[0]!.findAll('g[data-station]').map(column => column.findAll('text').map(each => each.text()).filter(Boolean))
    expect(words).toStrictEqual(passes.TARGET_LIST.map(({ names }) => [names[form]].flat().filter(Boolean)))
  })
})

describe('the numbers folded beneath the figure', () => {
  test('folds every gauge’s numbers shut as a table', () => {
    const widget = mount(PassesNeeded)
    expect(widget.findAll('details tbody tr')).toHaveLength(compared.GAUGES.length)
  })
})

describe('reaching a pin with a pointer', () => {
  test('picks a target only after the hold, moves on at once to the next, and lets go after the reach', async () => {
    const widget = mount(PassesNeeded)
    const [first, next] = passes.TARGET_LIST.filter(one => one.station !== passes.OPENS_ON.station)
    const pin    = (one: passes.Target) => widget.findAll('svg[role=group]')[1]!.find(`[data-station="${one.station}"]`)
    const shown  = (one: passes.Target): boolean => widget.find('[data-part=time]').attributes('aria-label')!.includes(one.label)
    await pin(first!).trigger('pointerenter')
    const early = shown(first!)
    await after(PAUSES.hold)
    const held = shown(first!)
    await pin(first!).trigger('pointerleave')
    await pin(next!).trigger('pointerenter')
    const moved = shown(next!)
    await pin(next!).trigger('pointerleave')
    await after(PAUSES.reach)
    expect([early, held, moved, shown(passes.OPENS_ON)]).toStrictEqual([false, true, true, true])
  })

  test('presses no pin that stands for no target', async () => {
    const widget = mount(PassesNeeded)
    const anchor = compared.GAUGES.find(one => !passes.targetAt(one.station))!
    await widget.findAll('svg[role=group]')[1]!.find(`[data-station="${anchor.station}"]`).trigger('click')
    expect(widget.find('[data-part=time]').attributes('aria-label')).toContain(passes.OPENS_ON.label)
  })
})

describe('the reach each pin on the coast takes', () => {
  test.for([358, 688])('gives every pin on the coast in a column %i wide a reach of its own, none overlapping another', async width => {
    const resize = resizing()
    const widget = mount(PassesNeeded)
    await resize(width)
    const pins = widget.find('svg[aria-label^="Each gauge on the coast"]').findAll('g[data-station]').map(pin => {
      const [x, y] = pin.attributes('transform')!.match(/-?[\d.]+/gu)!.map(Number)
      return { r: Number(pin.find('[data-part=hit]').attributes('r')), x: x!, y: y! }
    })
    expect(pins).toHaveLength(compared.GAUGES.length)
    expect(Math.min(...pins.map(pin => pin.r))).toBeGreaterThan(0)
    // Each center and radius rounds to a tenth, so two reaches meeting halfway may cross by a quarter pixel.
    expect(pins.flatMap((one, at) => pins.slice(at + 1)
      .filter(other => one.r + other.r > Math.hypot(one.x - other.x, one.y - other.y) + 0.25)
      .map(other => [one, other]))).toStrictEqual([])
  })
})
