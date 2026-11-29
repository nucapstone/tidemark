// @vitest-environment happy-dom
import { DURATIONS }    from '@tidemark/kit/drawing'
import { mount }        from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as analysis     from '../../../../lib/shared/analysis/graph.ts'
import { AnalysisGraph } from '../../../../theme/components/analysis/graph.tsx'
import { after, test }   from '../../../common/harness/mounting.ts'

/**
 * The top a step's box stands at on the drawing a mounted graph holds.
 */
const topOf = (drawn: ReturnType<typeof mount>, name: string): number =>
  Number(drawn.find(`[data-step="${name}"] .tr-dag-box`).attributes('y'))

/**
 * The controls in a mounted graph's lower left whose words open on `words`.
 */
const controls = (drawn: ReturnType<typeof mount>, words: string): ReturnType<typeof drawn.findAll> =>
  drawn.findAll('button').filter(button => button.text().startsWith(words))

/**
 * Whether a mounted graph stands expanded over the window.
 */
const expanded = (drawn: ReturnType<typeof mount>): boolean => drawn.classes().includes('fixed')

/**
 * The summary lines a step's box draws, read off a mounted graph.
 */
const told = (drawn: ReturnType<typeof mount>, name: string): string =>
  drawn.find(`[data-step="${name}"]`).findAll('.tr-dag-says').map(line => line.text()).join(' ')

const SUMMARY = analysis.by(analysis.STEPS, 'heights')!.process!.summary

describe('opening a step into its process', () => {
  test('opens a step a reader presses the control of, and closes it on a second press', async () => {
    const drawn  = mount(AnalysisGraph, { attachTo: document.body })
    const toggle = (): ReturnType<typeof drawn.find> => drawn.find('[data-toggle="heights"]')
    await toggle().trigger('click')
    expect(toggle().attributes('aria-expanded')).toBe('true')
    expect(drawn.find('[data-step="heights"]').findAll('.tr-dag-card').length).toBeGreaterThan(0)
    await toggle().trigger('click')
    expect(toggle().attributes('aria-expanded')).toBe('false')
    expect(drawn.findAll('.tr-dag-card')).toHaveLength(0)
  })

  test('opens a step from the keyboard and hands the focus back to its control once redrawn', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const first = drawn.find<SVGElement>('[data-toggle="heights"]')
    first.element.focus()
    await first.trigger('keydown', { key: 'Enter' })
    await after(0)
    expect((document.activeElement as SVGElement | null)?.dataset.toggle).toBe('heights')
    expect(drawn.find('[data-toggle="heights"]').attributes('aria-expanded')).toBe('true')
  })

  test('types nothing onto the line for a press on a step’s control', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await drawn.find('[data-toggle="heights"]').trigger('click')
    await after(DURATIONS.type * 20)
    expect(drawn.find<HTMLInputElement>('input').element.value).toBe('')
  })
})

describe('moving a step up or down its column from the keyboard', () => {
  test('moves a step down its column under Alt and the down arrow, and the reset sets it back', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const was   = topOf(drawn, 'ratings')
    expect(controls(drawn, 'Reset')).toHaveLength(0)
    await drawn.find('[data-step="ratings"]').trigger('keydown', { altKey: true, key: 'ArrowDown' })
    expect(topOf(drawn, 'ratings')).not.toBe(was)
    await controls(drawn, 'Reset')[0]!.trigger('click')
    expect(topOf(drawn, 'ratings')).toBe(was)
    expect(controls(drawn, 'Reset')).toHaveLength(0)
  })

  test.for([['ArrowDown', 1], ['ArrowUp', -1]] as const)('moves a step under Alt and %s that way, the focus staying on it', async ([key, sign]) => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const step  = drawn.find<SVGElement>('[data-step="ratings"]')
    const was   = topOf(drawn, 'ratings')
    step.element.focus()
    await step.trigger('keydown', { altKey: true, key })
    await after(0)
    expect(Math.sign(topOf(drawn, 'ratings') - was)).toBe(sign)
    expect((document.activeElement as SVGElement | null)?.dataset.step).toBe('ratings')
  })

})

describe('dragging a step up or down its column', () => {
  test('ends a drag the browser cancels, so a later move drags nothing', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const step  = drawn.find('[data-step="ratings"] .tr-dag-reach')
    await step.trigger('pointerdown', { button: 0, clientY: 0 })
    await step.trigger('pointermove', { clientY: 200 })
    window.dispatchEvent(new Event('pointercancel'))
    const held = topOf(drawn, 'ratings')
    await drawn.find('[data-step="ratings"] .tr-dag-reach').trigger('pointermove', { clientY: 400 })
    expect(topOf(drawn, 'ratings')).toBe(held)
  })

  test('drags a step a pointer holds once it moves past the slack, typing nothing for the press', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const step  = drawn.find('[data-step="ratings"] .tr-dag-reach')
    const was   = topOf(drawn, 'ratings')
    await step.trigger('pointerdown', { button: 0, clientY: 0 })
    await step.trigger('pointermove', { clientY: 200 })
    window.dispatchEvent(new Event('pointerup'))
    await drawn.find('[data-step="ratings"] .tr-dag-reach').trigger('click')
    expect(topOf(drawn, 'ratings')).toBeGreaterThan(was)
    await after(DURATIONS.type * 20)
    expect(drawn.find<HTMLInputElement>('input').element.value).toBe('')
  })

  test('drags nothing for a pointer that moves less than the slack, which presses the step', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const step  = drawn.find('[data-step="ratings"] .tr-dag-reach')
    const was   = topOf(drawn, 'ratings')
    await step.trigger('pointerdown', { button: 0, clientY: 0 })
    await step.trigger('pointermove', { clientY: 2 })
    window.dispatchEvent(new Event('pointerup'))
    await step.trigger('click')
    expect(topOf(drawn, 'ratings')).toBe(was)
    expect(drawn.emitted('pressed')).toStrictEqual([['ratings']])
  })
})

describe('expanding the graph over the window', () => {
  test('expands the graph, each step telling its summary, holds the page still, and minimizes it back', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    expect(told(drawn, 'heights')).toBe('')
    await controls(drawn, 'Expand')[0]!.trigger('click')
    expect(expanded(drawn)).toBe(true)
    expect(controls(drawn, 'Minimize')[0]!.attributes('aria-expanded')).toBe('true')
    expect(told(drawn, 'heights')).toBe(SUMMARY)
    await after(0)
    expect(document.body.style.overflow).toBe('hidden')
    await controls(drawn, 'Minimize')[0]!.trigger('click')
    expect(expanded(drawn)).toBe(false)
    expect(told(drawn, 'heights')).toBe('')
    await after(0)
    expect(document.body.style.overflow).not.toBe('hidden')
  })

  test('minimizes the expanded graph on Escape', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await controls(drawn, 'Expand')[0]!.trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await after(0)
    expect(expanded(drawn)).toBe(false)
  })

  test('opens a step into its process in the expanded view, its summary drawn once', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await controls(drawn, 'Expand')[0]!.trigger('click')
    await drawn.find('[data-toggle="heights"]').trigger('click')
    expect(drawn.find('[data-step="heights"]').findAll('.tr-dag-card').length).toBeGreaterThan(0)
    expect(told(drawn, 'heights')).toBe(SUMMARY)
  })

  test('moves a step under Alt and the down arrow in the expanded view', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await controls(drawn, 'Expand')[0]!.trigger('click')
    const was = topOf(drawn, 'ratings')
    await drawn.find('[data-step="ratings"]').trigger('keydown', { altKey: true, key: 'ArrowDown' })
    expect(topOf(drawn, 'ratings')).toBeGreaterThan(was)
  })

  test('draws no control expanding a graph standing in a window that draws its own frame', () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body, props: { windowed: true } })
    expect(controls(drawn, 'Expand')).toHaveLength(0)
  })
})
