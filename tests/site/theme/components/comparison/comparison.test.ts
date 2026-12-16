// @vitest-environment happy-dom
import { PAUSES }           from '@tidemark/kit/drawing'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as compared             from '../../../../../docs/.vitepress/lib/shared/comparison/gauges.ts'
import * as passes               from '../../../../../docs/.vitepress/lib/shared/comparison/passes.ts'
import { PassesNeeded }          from '../../../../../docs/.vitepress/theme/components/comparison/comparison.tsx'
import { MARKS }             from '../../../../../docs/.vitepress/theme/components/comparison/marks.ts'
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

/**
 * A figure at `goal`, opened on `station` where one is named.
 */
async function drawnAt(goal: number, station = ''): Promise<ReturnType<typeof mount>> {
  window.history.replaceState(null, '', `/?gauge=${station}`)
  const widget = mount(PassesNeeded)
  await widget.vm.$nextTick()
  await widget.findAll('[role=radiogroup][aria-label=Goal] input[type=radio]')[passes.GOALS.indexOf(goal as never)]!.trigger('click')
  return widget
}

/**
 * How far each settled column's tick stands from where its held pass falls
 * in proportion to the column's own height and count, in pixels.
 */
function tickMisses(widget: ReturnType<typeof mount>, goal: number): number[] {
  const chart = widget.findAll('svg[role=group]')[0]!
  return passes.TARGET_LIST.filter(each => each.needed(goal) !== null).map(each => {
    const column = chart.find(`[data-station="${each.station}"] [data-part=column]`).attributes()
    const tick   = chart.find(`[data-station="${each.station}"] [data-part=tick]`).attributes()
    const floor  = Number(column.y) + Number(column.height)
    return Math.abs(Number(tick.y1) - (floor - Number(column.height) * each.held(goal)! / each.needed(goal)!))
  })
}

/**
 * The span the time funnel of `target` reaches at `goal`, in centimeters.
 */
function spanAt(target: passes.Target, goal: number): number {
  const values = target.steps.flatMap(step => step.bounded ? [step.estimate, step.low, step.high] : [step.estimate])
  return Math.max(target.final + goal, ...values) - Math.min(target.final - goal, ...values) + 4
}

/**
 * Where the knob stands across the goal band as a share of its width, to two
 * places, or null where the target settles nowhere.
 */
function knobShare(time: ReturnType<ReturnType<typeof mount>['find']>): number | null {
  const knob = time.find('[data-part=knob] circle')
  const goal = time.findAll('path, rect').find(each => each.attributes('class')?.includes(MARKS.goal()))!.attributes()
  return knob.exists() ? Number(((Number(knob.attributes('cx')) - Number(goal.x)) / Number(goal.width)).toFixed(2)) : null
}

/**
 * Where the knob of `target` stands across the goal band at `goal`, from the
 * log of its count over the log of the most passes, to two places.
 */
const shareOf = (target: passes.Target, goal: number): number | null => {
  const needed = target.needed(goal)
  return needed === null ? null : Number((Math.log(needed) / Math.log(target.at)).toFixed(2))
}

/**
 * The attributes of the plot and the orderings with the figure `width` wide.
 */
async function laidAt(width: number): Promise<{ grid: string, orders: number, time: number }> {
  const resize = resizing()
  const widget = mount(PassesNeeded)
  await resize(width)
  return {
    grid   : widget.find('div.grid.gap-18').attributes('style') ?? '',
    orders : Number(widget.find('[data-part=orderings]').attributes('width')),
    time   : Number(widget.find('[data-part=time]').attributes('width'))
  }
}

const NEVER = passes.GOALS.flatMap(goal => passes.TARGET_LIST.filter(each => each.needed(goal) === null).map(each => ({ each, goal })))[0]!
const NONE  = passes.GOALS.flatMap(goal => passes.TARGET_LIST.filter(each => each.settles(goal).every(at => at === null)).map(each => ({ each, goal })))[0]!

describe('what each goal draws', () => {
  test.for(passes.GOALS)('puts each tick at ±%i where nine in ten orderings hold, in proportion to its column', async goal => {
    expect(Math.max(...tickMisses(await drawnAt(goal), goal))).toBeLessThan(0.6)
  })

  test('draws a target that never settles to the passes it holds, led by a greater-than sign', async () => {
    const widget = await drawnAt(NEVER.goal, NEVER.each.station)
    const column = widget.findAll('svg[role=group]')[0]!.find(`[data-station="${NEVER.each.station}"] [data-part=column]`).attributes()
    expect([Number(column.height) > 0, widget.find('p span.text-apricot-text').text()]).toStrictEqual([true, expect.stringMatching(/^>/u)])
  })

  test('says no ordering holds where none do', async () => {
    const widget = await drawnAt(NONE.goal, NONE.each.station)
    expect([widget.text().includes(`None hold within ${NONE.each.at} passes`), widget.find('[data-part=rule]').exists()])
      .toStrictEqual([true, NONE.each.needed(NONE.goal) !== null])
  })

  test.for(passes.TARGET_LIST.map(each => each.station))('heads the orderings with the count that settle for %s', async station => {
    const each   = passes.targetAt(station)!
    const widget = await drawnAt(passes.GOAL, station)
    expect(widget.text()).toMatch(new RegExp(`(?<!\\d)${each.settles(passes.GOAL).filter(at => at !== null).length} hold`, 'u'))
  })

  test.for(passes.GOALS)('draws the band, the goal band, and the knob of the picked target at ±%i', async goal => {
    const target = passes.OPENS_ON
    const time   = (await drawnAt(goal)).find('[data-part=time]')
    const marks  = (mark: string) => time.findAll('path, rect').filter(each => each.attributes('class')?.includes(mark))
    const needed = target.needed(goal)
    expect([marks(MARKS.band()), time.find('[data-part=knob]').exists(), knobShare(time)]).toStrictEqual([
      expect.arrayContaining([expect.anything()]),
      needed !== null,
      shareOf(target, goal)
    ])
    expect(Number(marks(MARKS.goal())[0]!.attributes('height'))).toBeCloseTo((Number(time.attributes('height')) - 48) * 2 * goal / spanAt(target, goal), 0)
  })

  test('lays the plot beside the columns from 1100 pixels, two parts to three', async () => {
    const below = await laidAt(1099)
    const from  = await laidAt(1100)
    const past  = await laidAt(1900)
    expect([below.grid.includes('fr'), from.grid]).toStrictEqual([false, expect.stringMatching(/lead.*2fr.*3fr/u)])
    expect((past.time - from.time) / (past.orders - from.orders)).toBeCloseTo(1.5, 1)
  })
})
