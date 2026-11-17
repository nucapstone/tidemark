// @vitest-environment happy-dom
import { DURATIONS }        from '@tidemark/kit/drawing'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { below }                        from '../../../../lib/shared/analysis/graph.ts'
import { KeyRecompute }                 from '../../../../theme/components/analysis/keys.tsx'
import { FRAME, after, resizing, test } from '../../../common/harness/mounting.ts'

/** Where each ribbon meets the next run, read off the `d` attribute every browser paints. */
const landings = (widget: ReturnType<typeof mount>): number[] => widget.findAll('svg path')
  .map(ribbon => Number(ribbon.attributes('d')!.match(/ (?<at>[\d.]+) V/u)!.groups!.at))

/** Where each block of the next run stands. */
const blocks = (widget: ReturnType<typeof mount>): number[] => widget.findAll('svg rect')
  .slice(widget.findAll('svg path').length)
  .map(block => Number(block.attributes('y')))

/** Where each name on the next run stands. */
const names = (widget: ReturnType<typeof mount>): number[] => {
  const right = Number(widget.findAll('svg rect').at(-1)!.attributes('x'))
  return widget.findAll('svg text')
    .filter(name => Number(name.attributes('x')) === right + 8)
    .map(name => Number(name.attributes('y')))
}

/** The middle of each next-run block's slot, a first-run block's height tall, where its name stands. */
const centers = (widget: ReturnType<typeof mount>): number[] => {
  const tall = Number(widget.find('svg rect').attributes('height'))
  return blocks(widget).map(top => top + tall / 2)
}

/** How many keyed steps the next run reads back, as the drawing counts them. */
const readBack = (widget: ReturnType<typeof mount>): number => Number(widget.find('svg').text().match(/(?<count>\d+) read back/u)!.groups!.count)

/** What the next run computes after each choice that recomputes a step. */
const COMPUTES = [
  { choice: 1, computes: 'Next run3 compute' },
  { choice: 2, computes: 'Next run26 compute' }
] as const

describe('the keys a change reaches', () => {
  test('open on a setting changed, its choice pressed', () => {
    const widget = mount(KeyRecompute)
    expect(widget.findAll('label').map(choice => choice.attributes('data-state'))).toStrictEqual(['unchecked', 'checked', 'unchecked', 'unchecked'])
  })

  test('read none back once a Python file changed, and every one once nothing did', async () => {
    const widget = mount(KeyRecompute)
    await widget.findAll('[type=radio]')[3]!.trigger('click')
    const none = readBack(widget)
    await widget.findAll('[type=radio]')[0]!.trigger('click')
    expect([none, readBack(widget)]).toStrictEqual([0, widget.findAll('svg rect').length / 2])
  })

  test('reads back fewer steps after new passes than after a setting', async () => {
    const widget  = mount(KeyRecompute)
    const setting = readBack(widget)
    await widget.findAll('[type=radio]')[2]!.trigger('click')
    expect(readBack(widget)).toBeLessThan(setting)
  })

  test.for(COMPUTES)('compute $computes after choice $choice', async ({ choice, computes }) => {
    const widget = mount(KeyRecompute)
    await widget.findAll('[type=radio]')[choice]!.trigger('click')
    expect(widget.find('svg').text()).toContain(computes)
  })

  test('draws the narrow runs on a phone', async () => {
    const resize = resizing()
    const widget = mount(KeyRecompute, { attachTo: document.body })
    await resize(342)
    expect(widget.find('svg').attributes('viewBox')).toMatch(/^0 0 342 /u)
  })
})

describe('a step pressed on the first run', () => {
  test('recomputes that step and every step built on it, with no choice pressed', async () => {
    const widget = mount(KeyRecompute)
    const steps  = widget.findAll('button')
    await steps.find(step => step.attributes('aria-label') === 'Change heights')!.trigger('click')
    const pressed = steps.map(step => step.attributes('aria-pressed'))
    const counted = Number(widget.find('svg').text().match(/Next run(?<count>\d+) compute/u)!.groups!.count)
    expect(pressed.filter(on => on === 'true')).toHaveLength(1)
    expect(counted).toBe(below('heights').size)
    expect(readBack(widget)).toBe(steps.length - counted)
    expect(widget.findAll('label').map(choice => choice.attributes('data-state'))).not.toContain('checked')
  })

  test.for(COMPUTES)('clears on a second press back to choice $choice, $computes, its choice pressed again', async ({ choice, computes }) => {
    const widget = mount(KeyRecompute)
    await widget.findAll('[type=radio]')[choice]!.trigger('click')
    const states = widget.findAll('label').map(label => label.attributes('data-state'))
    const step   = widget.findAll('button')[0]!
    await step.trigger('click')
    await step.trigger('click')
    expect(step.attributes('aria-pressed')).toBe('false')
    expect(widget.find('svg').text()).toContain(computes)
    expect(widget.findAll('label').map(label => label.attributes('data-state'))).toStrictEqual(states)
  })
})

describe('the ribbons joining the two runs', () => {
  test.override({ frame: 'clocked' })

  test('glide onto the next run’s blocks after a press, drawn as each path’s own '
   + 'shape', async () => {
    const widget = mount(KeyRecompute)
    const before = landings(widget)
    expect(before).toStrictEqual(blocks(widget))
    await widget.findAll('[type=radio]')[3]!.trigger('click')
    await after(DURATIONS.settle / 2)
    const midway = landings(widget)
    expect(names(widget), 'the names glide with their blocks').toStrictEqual(centers(widget))
    await after(DURATIONS.settle + FRAME)
    expect(midway).not.toStrictEqual(before)
    expect(midway).not.toStrictEqual(landings(widget))
    expect(landings(widget)).toStrictEqual(blocks(widget))
  })
})
