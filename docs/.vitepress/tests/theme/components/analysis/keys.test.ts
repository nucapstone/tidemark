// @vitest-environment happy-dom
import { DURATIONS }        from '@tidemark/kit/drawing'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { KeyRecompute }                 from '../../../../theme/components/analysis/keys.tsx'
import { FRAME, after, resizing, test } from '../../../common/harness/mounting.ts'

/** Where each ribbon meets the next run, read off the `d` attribute every browser paints. */
const landings = (widget: ReturnType<typeof mount>): number[] => widget.findAll('svg path')
  .map(ribbon => Number(ribbon.attributes('d')!.match(/ (?<at>[\d.]+) V/u)!.groups!.at))

/** Where each block of the next run stands. */
const blocks = (widget: ReturnType<typeof mount>): number[] => widget.findAll('svg rect')
  .slice(widget.findAll('svg path').length)
  .map(block => Number(block.attributes('y')))

/** How many keyed steps the next run reads back, as the drawing counts them. */
const readBack = (widget: ReturnType<typeof mount>): number => Number(widget.find('svg').text().match(/(?<count>\d+) read back/u)!.groups!.count)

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

  test.for([
    { choice: 1, computes: 'Next run3 compute' },
    { choice: 2, computes: 'Next run10 compute' }
  ])('compute $computes after choice $choice', async ({ choice, computes }) => {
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
    await after(DURATIONS.settle + FRAME)
    expect(midway).not.toStrictEqual(before)
    expect(midway).not.toStrictEqual(landings(widget))
    expect(landings(widget)).toStrictEqual(blocks(widget))
  })
})
