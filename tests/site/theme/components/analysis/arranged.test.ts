// @vitest-environment happy-dom
import { DURATIONS } from '@tidemark/kit/drawing'
import { mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { GRAPH } from '../../../../../docs/.vitepress/lib/shared/analysis/schemas.ts'
import * as analysis from '../../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import * as plate from '../../../../../docs/.vitepress/lib/shared/analysis/plate.ts'
import { Arranged } from '../../../../../docs/.vitepress/theme/components/analysis/arranged.ts'
import { AnalysisGraph } from '../../../../../docs/.vitepress/theme/components/analysis/graph.tsx'
import { between, controls, expanded, opening, told, topOf } from '../../../common/analysis/mounted.ts'
import { FRAME, after, test } from '../../../common/harness/mounting.ts'

const SUMMARY = analysis.by(analysis.STEPS, 'heights')!.process!.summary
const PLAN = analysis.laid()
const TOPMOST = PLAN.steps.toSorted((one, two) => PLAN.at.get(one.name)!.y - PLAN.at.get(two.name)!.y)[0]!.name
const MOVED = between(PLAN)

describe('opening a step into its process', () => {
  test('draws no control opening a step on the page', () => {
    expect(mount(AnalysisGraph, { attachTo: document.body }).findAll('[data-toggle]')).toHaveLength(0)
  })

  test('opens a step a reader presses the control of, and closes it on a second press', async () => {
    const drawn = await opening()
    const toggle = (): ReturnType<typeof drawn.find> => drawn.find('[data-toggle="heights"]')
    await toggle().trigger('click')
    expect(toggle().attributes('aria-expanded')).toBe('true')
    expect(drawn.find('[data-step="heights"]').findAll('.tr-dag-card').length).toBeGreaterThan(0)
    await toggle().trigger('click')
    expect(toggle().attributes('aria-expanded')).toBe('false')
    expect(drawn.findAll('.tr-dag-card')).toHaveLength(0)
  })

  test('opens a step from the keyboard and hands the focus back to its control once redrawn', async () => {
    const drawn = await opening()
    const first = drawn.find<SVGElement>('[data-toggle="heights"]')
    first.element.focus()
    await first.trigger('keydown', { key: 'Enter' })
    await after(0)
    expect((document.activeElement as SVGElement | null)?.dataset.toggle).toBe('heights')
    expect(drawn.find('[data-toggle="heights"]').attributes('aria-expanded')).toBe('true')
  })

  test('types nothing onto the line for a press on a step’s control', async () => {
    const drawn = await opening()
    await drawn.find('[data-toggle="heights"]').trigger('click')
    await after(DURATIONS.type * 20)
    expect(drawn.find<HTMLInputElement>('input').element.value).toBe('')
  })
})

describe('moving a step up or down its column from the keyboard', () => {
  test('moves a step down its column under Alt and the down arrow, and the reset sets it back', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const was = topOf(drawn, MOVED)
    expect(controls(drawn, 'Reset')).toHaveLength(0)
    await drawn.find(`[data-step="${MOVED}"]`).trigger('keydown', { altKey: true, key: 'ArrowDown' })
    expect(topOf(drawn, MOVED)).not.toBe(was)
    await controls(drawn, 'Reset')[0]!.trigger('click')
    expect(topOf(drawn, MOVED)).toBe(was)
    expect(controls(drawn, 'Reset')).toHaveLength(0)
  })

  test.for([
    ['ArrowDown', 1],
    ['ArrowUp', -1]
  ] as const)('moves a step under Alt and %s that way, the focus staying on it', async ([key, sign]) => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const step = drawn.find<SVGElement>(`[data-step="${MOVED}"]`)
    const was = topOf(drawn, MOVED)
    step.element.focus()
    await step.trigger('keydown', { altKey: true, key })
    await after(0)
    expect(Math.sign(topOf(drawn, MOVED) - was)).toBe(sign)
    expect((document.activeElement as SVGElement | null)?.dataset.step).toBe(MOVED)
  })

  test.for([
    ['ArrowDown', 'foot'],
    ['ArrowUp', 'head']
  ] as const)('stops a step Alt and %s move at the %s of its column', ([key]) => {
    const arranged = new Arranged()
    const frame = Object.assign(document.createElement('div'), { innerHTML: plate.analysisGraph(PLAN) })
    frame.addEventListener('keydown', arranged.keyed)
    const step = frame.querySelector(`[data-step="${MOVED}"]`)!
    const press = (): number => {
      step.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, bubbles: true, key }))
      return arranged.plan.value.at.get(MOVED)!.y
    }
    const tops = Array.from({ length: Math.ceil(PLAN.height / GRAPH.drag.step) + 1 }, press)
    expect(tops.at(-1)).toBe(tops.at(-2))
    expect(Math.abs(tops.at(-1)! - PLAN.at.get(MOVED)!.y)).toBeLessThan(PLAN.height)
  })

  test('keeps a moved step a step below where it would stand once another step opens', async () => {
    const drawn = await opening()
    await drawn.find(`[data-step="${MOVED}"]`).trigger('keydown', { altKey: true, key: 'ArrowDown' })
    await drawn.find('[data-toggle="heights"]').trigger('click')
    const free = analysis.laid(analysis.STEPS, GRAPH, { opened: new Set(['heights']), told: true })
    expect(topOf(drawn, MOVED) - free.at.get(MOVED)!.y).toBeCloseTo(GRAPH.drag.step, 1)
  })
})

describe('dragging the topmost step past the top of the plate', () => {
  test('drags the topmost step up past the top of the plate while every other column holds still', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const others = PLAN.steps.filter(step => PLAN.at.get(step.name)!.depth !== PLAN.at.get(TOPMOST)!.depth)
    const held = others.map(step => topOf(drawn, step.name))
    const step = drawn.find(`[data-step="${TOPMOST}"] .tr-dag-reach`)
    await step.trigger('pointerdown', { button: 0, clientY: 0 })
    await step.trigger('pointermove', { clientY: -PLAN.height })
    window.dispatchEvent(new Event('pointerup'))
    expect(topOf(drawn, TOPMOST)).toBeLessThan(PLAN.at.get(TOPMOST)!.y + 1)
    expect(others.map(one => topOf(drawn, one.name))).toStrictEqual(held)
  })

  test('pins a step dragged past the top at the offset it took, not where the pointer went', () => {
    const arranged = new Arranged()
    const frame = Object.assign(document.createElement('div'), { innerHTML: plate.analysisGraph(PLAN) })
    arranged.frame.value = frame
    frame.addEventListener('pointerdown', arranged.held)
    frame.addEventListener('pointermove', arranged.moved)
    const step = frame.querySelector(`[data-step="${TOPMOST}"]`)!
    step.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientY: 0 }))
    step.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientY: -PLAN.height }))
    expect(arranged.pins.value.get(TOPMOST)).toBe(arranged.plan.value.moved.get(TOPMOST))
  })
})

describe('gliding the boxes as they move', () => {
  test('glides a step’s open control by how far the right end of its box moved', async () => {
    const glided = vi.spyOn(Element.prototype, 'animate').mockReturnValue(new EventTarget() as Animation)
    const drawn = await opening()
    await drawn.find('[data-toggle="heights"]').trigger('click')
    await after(0)
    const before = analysis.laid(analysis.STEPS, GRAPH, { told: true }).at.get('heights')!
    const now = analysis.laid(analysis.STEPS, GRAPH, { opened: new Set(['heights']), told: true }).at.get('heights')!
    const at = glided.mock.contexts.findIndex(one => (one as SVGElement).dataset.toggle === 'heights')
    const frames = glided.mock.calls[at]![0] as Keyframe[]
    expect(frames[0]!.transform).toBe(`translate(${before.right - now.right}px, ${before.y - now.y}px)`)
  })
})

describe('dragging a step up or down its column', () => {
  test('ends a drag the browser cancels, so a later move drags nothing', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const step = drawn.find(`[data-step="${MOVED}"] .tr-dag-reach`)
    await step.trigger('pointerdown', { button: 0, clientY: 0 })
    await step.trigger('pointermove', { clientY: 200 })
    window.dispatchEvent(new Event('pointercancel'))
    const held = topOf(drawn, MOVED)
    await drawn.find(`[data-step="${MOVED}"] .tr-dag-reach`).trigger('pointermove', { clientY: 400 })
    expect(topOf(drawn, MOVED)).toBe(held)
  })

  test('drags a step a pointer holds once it moves past the slack, typing nothing for the press', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const step = drawn.find(`[data-step="${MOVED}"] .tr-dag-reach`)
    const was = topOf(drawn, MOVED)
    await step.trigger('pointerdown', { button: 0, clientY: 0 })
    await step.trigger('pointermove', { clientY: 200 })
    window.dispatchEvent(new Event('pointerup'))
    await drawn.find(`[data-step="${MOVED}"] .tr-dag-reach`).trigger('click')
    expect(topOf(drawn, MOVED)).toBeGreaterThan(was)
    await after(DURATIONS.type * 20)
    expect(drawn.find<HTMLInputElement>('input').element.value).toBe('')
  })

  test('drags nothing for a pointer that moves less than the slack, which presses the step', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const step = drawn.find(`[data-step="${MOVED}"] .tr-dag-reach`)
    const was = topOf(drawn, MOVED)
    await step.trigger('pointerdown', { button: 0, clientY: 0 })
    await step.trigger('pointermove', { clientY: 2 })
    window.dispatchEvent(new Event('pointerup'))
    await step.trigger('click')
    expect(topOf(drawn, MOVED)).toBe(was)
    expect(drawn.emitted('pressed')).toStrictEqual([[MOVED]])
  })
})

describe('pressing a step once a drag ends', () => {
  test('presses the step on the click after a drag the browser cancels', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const step = drawn.find(`[data-step="${MOVED}"] .tr-dag-reach`)
    await step.trigger('pointerdown', { button: 0, clientY: 0 })
    await step.trigger('pointermove', { clientY: 200 })
    window.dispatchEvent(new Event('pointercancel'))
    await drawn.find(`[data-step="${MOVED}"] .tr-dag-reach`).trigger('click')
    expect(drawn.emitted('pressed')).toStrictEqual([[MOVED]])
  })

  test('presses the step on the next press after a drag the browser sends no click for', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const step = (): ReturnType<typeof drawn.find> => drawn.find(`[data-step="${MOVED}"] .tr-dag-reach`)
    await step().trigger('pointerdown', { button: 0, clientY: 0 })
    await step().trigger('pointermove', { clientY: 200 })
    window.dispatchEvent(new Event('pointerup'))
    await step().trigger('pointerdown', { button: 0, clientY: 0 })
    window.dispatchEvent(new Event('pointerup'))
    await step().trigger('click')
    expect(drawn.emitted('pressed')).toStrictEqual([[MOVED]])
  })
})

describe('expanding the graph over the window', () => {
  test('expands the graph, each step telling its summary, holds the page still, and minimizes it back', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    expect(told(drawn, 'heights')).toBe('')
    await controls(drawn, 'Expand')[0]!.trigger('click')
    expect([expanded(drawn), drawn.attributes('role'), drawn.attributes('aria-modal')]).toStrictEqual([
      true,
      'dialog',
      'true'
    ])
    expect(drawn.attributes('style')).toContain('z-index: calc(var(--vp-z-index-backdrop) + var(--tm-stack-1))')
    expect([controls(drawn, 'Minimize')[0]!.attributes('aria-expanded'), told(drawn, 'heights')]).toStrictEqual([
      'true',
      SUMMARY
    ])
    await after(0)
    expect(document.documentElement.style.overflow).toBe('hidden')
    await controls(drawn, 'Minimize')[0]!.trigger('click')
    expect([expanded(drawn), drawn.attributes('role'), told(drawn, 'heights')]).toStrictEqual([false, undefined, ''])
    await after(0)
    expect(document.documentElement.style.overflow).not.toBe('hidden')
  })

  test('minimizes the expanded graph on Escape', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await controls(drawn, 'Expand')[0]!.trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await after(0)
    expect(expanded(drawn)).toBe(false)
  })

  test('opens a step into its process in the expanded view, its summary drawn once', async () => {
    const drawn = await opening()
    await drawn.find('[data-toggle="heights"]').trigger('click')
    expect(drawn.find('[data-step="heights"]').findAll('.tr-dag-card').length).toBeGreaterThan(0)
    expect(told(drawn, 'heights')).toBe(SUMMARY)
  })

  test('moves a step under Alt and the down arrow in the expanded view', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await controls(drawn, 'Expand')[0]!.trigger('click')
    const was = topOf(drawn, MOVED)
    await drawn.find(`[data-step="${MOVED}"]`).trigger('keydown', { altKey: true, key: 'ArrowDown' })
    expect(topOf(drawn, MOVED)).toBeGreaterThan(was)
  })

  test('draws no control expanding a graph standing in a window that draws its own frame', () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body, props: { windowed: true } })
    expect(controls(drawn, 'Expand')).toHaveLength(0)
  })
})

describe('holding the page still behind the expanded graph', () => {
  test('leaves the page scrollable once Escape closes the search and the expanded graph together', async () => {
    const drawn = await opening()
    await after(0)
    const found = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await after(0)
    document.body.style.overflow = found
    expect(expanded(drawn)).toBe(false)
    expect(document.body.style.overflow).not.toBe('hidden')
    expect(document.documentElement.style.overflow).not.toBe('hidden')
  })
})

describe('keeping the focus inside the expanded graph', () => {
  test.override({ frame: 'clocked' })

  test('returns focus to Expand when a reader presses Escape on the Heights toggle', async () => {
    const drawn = await opening()
    await after(2 * FRAME)
    const toggle = drawn.find<SVGElement>('[data-toggle="heights"]')
    toggle.element.focus()
    expect(document.activeElement).toBe(toggle.element)
    await toggle.trigger('keydown', { key: 'Escape' })
    await after(2 * FRAME)
    expect(document.activeElement).toBe(controls(drawn, 'Expand')[0]!.element)
  })

  test('hides the page beside the expanded graph from assistive technology, handing the focus back to Expand on minimize', async () => {
    const link = Object.assign(document.createElement('a'), { href: '#anchors', textContent: 'Anchors and Targets' })
    document.body.append(link)
    const drawn = await opening()
    await after(2 * FRAME)
    expect([link.inert, drawn.element.hasAttribute('inert')]).toStrictEqual([true, false])
    expect(drawn.attributes('style')).toContain('pointer-events: auto')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await after(2 * FRAME)
    expect(link.inert).toBe(false)
    expect(document.activeElement).toBe(controls(drawn, 'Expand')[0]!.element)
  })
})

/**
 * Each way back from the expanded view to the page, beside its name.
 */
const BACK: readonly (readonly [string, (drawn: ReturnType<typeof mount>) => Promise<unknown> | undefined])[] = [
  ['the minimize control', drawn => controls(drawn, 'Minimize')[0]!.trigger('click')],
  [
    'Escape',
    () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    }
  ]
]

describe('leaving the expanded view', () => {
  test.for(BACK)(
    'closes every open step as %s sets the graph back, where Escape then lays nothing out',
    async ([, back]) => {
      const glided = vi.spyOn(Element.prototype, 'animate').mockReturnValue(new EventTarget() as Animation)
      const drawn = await opening()
      await drawn.find('[data-toggle="heights"]').trigger('click')
      await back(drawn)
      await after(0)
      expect(drawn.findAll('.tr-dag-card')).toHaveLength(0)
      glided.mockClear()
      await BACK[1]![1](drawn)
      await after(0)
      expect(glided).not.toHaveBeenCalled()
      await controls(drawn, 'Expand')[0]!.trigger('click')
      expect(drawn.find('[data-toggle="heights"]').attributes('aria-expanded')).toBe('false')
    }
  )
})
