// @vitest-environment happy-dom
import * as timing              from '@tidemark/kit/drawing'
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import * as analysis           from '../../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import { AnalysisGraph }       from '../../../../../docs/.vitepress/theme/components/analysis/graph.tsx'
import { after, asking, test } from '../../../common/harness/mounting.ts'

/**
 * The graph on an empty page, beside a way to type on its command line, to
 * press a key there, to press a step with the pointer or a key, to reach a
 * step, to run the line, and to read where each step stands.
 */
const graph = () => {
  const drawn = mount(AnalysisGraph, { attachTo: document.body })
  const field = drawn.find<HTMLInputElement>('input')
  return {
    field  : field,
    key    : (key: string) => field.trigger('keydown', { key }),
    line   : () => drawn.find('[role="group"]'),
    press  : (name: string) => drawn.find(`.tr-dag [data-step="${name}"] .tr-dag-reach`)
      .trigger('click'),
    ran    : () => drawn.find('svg.tr-dag').attributes('data-run'),
    reach  : (name: string, key: string) => drawn.find(`.tr-dag [data-step="${name}"]`)
      .trigger('keydown', { key }),
    ret    : () => drawn.find('button[aria-label="Run the command"]').trigger('click'),
    stages : () => Object.fromEntries(drawn.findAll('.tr-dag [data-step]')
      .map(step => [step.attributes('data-step')!, step.attributes('data-run')])),
    step   : (name: string) => drawn.find<HTMLElement>(`.tr-dag [data-step="${name}"]`).element,
    type   : (text: string) => field.setValue(text)
  }
}

const ghost = (): string => document.querySelector('input')!.previousElementSibling!.textContent!

describe('typing on the command line', () => {
  test('offers the step the typed letters begin behind them, first in name order', async () => {
    await graph().type('c')
    expect(ghost()).toBe('catalog')
  })

  test.for(['Tab', 'ArrowRight'])('takes the offered step on %s with the caret at the end', async key => {
    const line = graph()
    await line.type('gr')
    line.field.element.setSelectionRange(2, 2)
    await line.key(key)
    expect(line.field.element.value).toBe('ground_tracks')
  })

  test('leaves the letters as typed on Tab with the caret inside them', async () => {
    const line = graph()
    await line.type('gr')
    line.field.element.setSelectionRange(1, 1)
    await line.key('Tab')
    expect(line.field.element.value).toBe('gr')
  })

  test('leaves Tab to move the focus where nothing is offered', async () => {
    const line  = graph()
    await line.type('looks')
    const event = new KeyboardEvent('keydown', { cancelable: true, key: 'Tab' })
    line.field.element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  test('offers nothing once the typed name is a whole step', async () => {
    await graph().type('looks')
    expect(ghost()).toBe('looks')
  })
})

describe('pressing a step', () => {
  test('types its name onto the line a letter at a time, leaving the focus where the pointer left it', async () => {
    const line = graph()
    await line.press('cycles')
    await after(timing.DURATIONS.type * 2)
    expect(line.field.element.value).toBe('cy')
    await after(timing.DURATIONS.type * 'cycles'.length)
    expect(line.field.element.value).toBe('cycles')
    expect(document.activeElement).not.toBe(line.field.element)
  })

  test('keeps up the card a pointer opened once its name is typed', async () => {
    const line = graph()
    await line.press('cycles')
    line.step('cycles').focus()
    await after(timing.DURATIONS.type * 'cycles'.length * 2 + timing.PAUSES.step)
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull()
  })

  test.for([
    ['Enter', 'no-preference'],
    [' ',     'no-preference'],
    ['Enter', 'reduce'],
    [' ',     'reduce']
  ] as const)(
    'types a step pressed with %j onto the line, ready for return, where motion is %s',
    async ([key, wanted]) => {
      await asking(wanted)
      const line = graph()
      await line.reach('cycles', key)
      await after(timing.DURATIONS.type * 'cycles'.length)
      expect(line.field.element.value).toBe('cycles')
      expect(document.activeElement).toBe(line.field.element)
    }
  )

  test('types the whole name at once for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const line = graph()
    await line.press('cycles')
    expect(line.field.element.value).toBe('cycles')
  })
})

describe('running the line', () => {
  test('runs the step typed and every step it reads, in the order the plate draws them', async () => {
    const line = graph()
    await line.type('cycles')
    await line.key('Enter')
    expect(line.ran()).toBe('1')
    expect(line.stages()).toMatchObject({ anchors: 'out', catalog: 'now', cycles: 'due', tracks: 'due' })
  })

  test('runs every step the graph declares but those a run names where nothing is typed, as the command does', async () => {
    const line = graph()
    await line.ret()
    expect(Object.entries(line.stages()).filter(([, stage]) => stage === 'out').map(([name]) => name).toSorted())
      .toStrictEqual(analysis.STEPS.map(step => step.name).filter(name => analysis.named(name)).toSorted())
  })

})

describe('a name the graph does not declare', () => {
  test('marks the line in red, and says so to a screen reader alone', async () => {
    const line = graph()
    await line.type('stationz')
    await line.ret()
    expect(line.line().attributes('data-invalid')).toBe('')
    expect(line.field.attributes('aria-invalid')).toBe('true')
    expect(document.querySelector(`[id="${line.field.attributes('aria-describedby')!}"]`)!.textContent)
      .toBe('stationz is not a step this graph declares')
    expect(line.ran()).not.toBe('1')
  })

  test('shakes the name it refuses, and holds it still for a reader who prefers reduced motion', async () => {
    const shaken = vi.spyOn(Element.prototype, 'animate').mockReturnValue(new EventTarget() as Animation)
    const line   = graph()
    await line.type('stationz')
    await line.ret()
    expect(shaken).toHaveBeenCalledOnce()
    expect(shaken).toHaveBeenCalledWith(expect.any(Array), {
      duration : timing.DURATIONS.shake,
      easing   : timing.EASED
    })
    await asking('reduce')
    await line.ret()
    expect(shaken).toHaveBeenCalledOnce()
  })

  test('clears the mark once the name is typed again', async () => {
    const line = graph()
    await line.type('stationz')
    await line.ret()
    await line.type('stations')
    expect(line.line().attributes('data-invalid')).toBeUndefined()
  })

})

describe('a run the line starts', () => {
  test('holds the typed step still while the run plays', async () => {
    const line = graph()
    await line.type('cycles')
    await line.ret()
    expect(line.field.attributes('readonly')).toBeDefined()
  })

  test('runs a whole step written by pressing it, the run starting only on return', async () => {
    await asking('reduce')
    const line = graph()
    await line.press('tracks')
    expect(line.ran()).not.toBe('1')
    await line.key('Enter')
    expect(line.stages()).toMatchObject({ catalog: 'now', tracks: 'due' })
    expect(analysis.runOf(analysis.laid(), 'tracks')).toStrictEqual(['catalog', 'parts', 'tracks'])
  })
})
