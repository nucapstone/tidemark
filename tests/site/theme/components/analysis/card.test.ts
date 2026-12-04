// @vitest-environment happy-dom
import { Card }                 from '@tidemark/kit/chrome'
import { PAUSES }               from '@tidemark/kit/drawing'
import { mount }                from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'

import * as analysis     from '../../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import * as sheet        from '../../../../../docs/.vitepress/lib/shared/analysis/sheet.ts'
import { stepCard }      from '../../../../../docs/.vitepress/theme/components/analysis/card.tsx'
import { AnalysisGraph } from '../../../../../docs/.vitepress/theme/components/analysis/graph.tsx'
import { after, test }   from '../../../common/harness/mounting.ts'

vi.hoisted(() => vi.resetModules())
vi.mock(import('@tidemark/kit/chrome'), async original => ({
  ...await original(),
  SEATING: { edge: 20, gap: 8 }
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('@tidemark/kit/chrome')
  vi.resetModules()
})

const SHUT = PAUSES.step

const card = (): HTMLElement | null => document.querySelector('[role="tooltip"]')

/**
 * The graph on an empty page, beside a way to point at a step, to tab onto
 * one, to press a key on one, and to leave the drawing.
 */
const graph = () => {
  const drawn = mount(AnalysisGraph, { attachTo: document.body })
  const at    = (name: string) => drawn.find(`.tr-dag [data-step="${name}"]`)
  return {
    focus : (name: string) => at(name).trigger('focusin'),
    key   : (name: string, key: string) => at(name).trigger('keydown', { key }),
    leave : () => drawn.find('div:has(> svg.tr-dag)').trigger('pointerleave'),
    point : (name: string, sent = 'pointermove') => at(name).find('.tr-dag-reach').trigger(sent)
  }
}

const row = (label: string): HTMLElement | undefined =>
  [...card()!.querySelectorAll<HTMLElement>('[data-side]')]
    .find(one => one.querySelector('span')!.textContent === label)

describe('the card a step opens', () => {
  test('opens in place of the browser’s own tooltip on the step a pointer falls inside', async () => {
    await graph().point('crossings')
    expect(card()!.getAttribute('role')).toBe('tooltip')
    expect(card()!.querySelector('b')!.textContent).toBe('crossings')
  })

  test('writes the step as its function, naming each step it reads as an argument', async () => {
    await graph().point('crossings')
    expect(card()!.querySelector('b + span')!.textContent).toBe('(stations, tracks)')
  })

  test('closes its band on the kind the step returns', async () => {
    await graph().point('catalog')
    expect(card()!.querySelector('div > span:last-child')!.textContent).toBe('object')
  })

  test('sets the code in the sentence of a step declaring no process as code, rather than printing its backticks', () => {
    const lone: analysis.Step[] = [{ kind: 'object', name: 'alone', reads: [], says: 'Read by `Catalog.anchors`' }]
    const plan                  = analysis.laid(lone)
    const drawn                 = mount({
      setup: () => {
        const opened = new Card<analysis.Step>(SHUT)
        return () => stepCard(lone[0]!, plan, opened)
      }
    })
    expect(drawn.find('p code').text()).toBe('Catalog.anchors')
    expect(drawn.find('p').text()).not.toContain('`')
  })

  test('sets the step’s words in the color its mark takes as text, apart from its band’s hue', async () => {
    await graph().point('crossings')
    const mark = analysis.markOf(analysis.by(analysis.STEPS, 'crossings')!)
    expect(card()!.querySelector('b')!.style.color).toBe(analysis.word(mark))
    expect(analysis.word(mark)).not.toBe(analysis.ink(mark))
  })

  test('stands the step’s column up the band, the tick of its own column drawn long', async () => {
    await graph().point('looks')
    const staff = card()!.querySelector('[role="img"]')!
    expect(staff.getAttribute('aria-label')).toBe(`Column 5 of ${analysis.laid().columns.length}`)
    expect([...staff.children].findIndex(tick => 'on' in (tick as HTMLElement).dataset)).toBe(4)
  })

})

/**
 * Every setting and function an operation names, in the order `operations`
 * runs them, a split's branches one after another.
 */
const named = (operations: readonly (sheet.Operation | sheet.Split)[]): string[] =>
  operations.flatMap(one => sheet.splits(one)
    ? one.branches.flatMap(branch => named(branch.operations))
    : [...one.settings.map(sheet.said), ...one.runs])

describe('the process the card sets out', () => {
  const heights = analysis.by(analysis.STEPS, 'heights')!.process!

  test('sets the step’s summary in place of its sentence, as its open box does', async () => {
    await graph().point('heights')
    expect(card()!.querySelector('p')!.textContent).toBe(heights.summary)
    expect(card()!.textContent).not.toContain(analysis.by(analysis.STEPS, 'heights')!.says)
  })

  test('sets out every operation in order, each setting beside its default and each function it runs', async () => {
    await graph().point('heights')
    const flow = card()!.querySelector('ol')!
    expect(flow.children).toHaveLength(heights.operations.length)
    expect([...card()!.querySelectorAll('ol span:not(:first-child)')].map(part => part.textContent))
      .toStrictEqual(named(heights.operations))
    expect(card()!.textContent).toContain('radius_m = 5000')
  })

  test('sets a split’s branches side by side under what it splits by, each under its name', async () => {
    await graph().point('heights')
    const sides = heights.operations.find(sheet.splits)!
    const split = card()!.querySelector('ol > li:nth-child(2) > div')!
    expect(split.querySelector('span')!.textContent).toBe(sides.over)
    expect([...split.querySelectorAll(':scope > div > div > span:first-child')].map(name => name.textContent))
      .toStrictEqual(sides.branches.map(branch => branch.name))
  })

  test('holds the card one seating edge inside the window, scrolling within it where it runs taller', async () => {
    await graph().point('heights')
    expect(card()!.style.maxHeight).toBe('calc(100dvh - 40px)')
    expect(card()!.className).toContain('overflow-y-auto')
  })
})

describe('the well of the card', () => {
  test('names the steps a step reads and those reading it, beside how many each row names', async () => {
    await graph().point('crossings')
    expect([...row('Reads')!.querySelectorAll('span:nth-of-type(2) > span')].map(chip => chip.textContent))
      .toStrictEqual(['stations', 'tracks'])
    expect(row('Reads')!.querySelector('[title] .visually-hidden')!.textContent).toBe('Reads 2 steps')
    expect(row('Read by')!.querySelector('[title] .visually-hidden')!.textContent)
      .toBe('Read by 4 steps')
  })

  test('counts one step in the singular', async () => {
    const drawn = graph()
    await drawn.point('traces')
    expect(row('Read by')).toBeUndefined()
    expect(card()!.querySelector('[data-side] [title]')!.getAttribute('title'))
      .toBe('Reads 3 steps')
    await drawn.point('cycles')
    expect(row('Read by')!.querySelector('[title]')!.getAttribute('title')).toBe('Read by 1 step')
  })

  test('leaves the well off a step that reads no step and that no step reads', () => {
    const lone: analysis.Step[] = [{ kind: 'object', name: 'alone', reads: [], says: 'Stands apart' }]
    const plan                  = analysis.laid(lone)
    const drawn                 = mount({
      setup: () => {
        const opened = new Card<analysis.Step>(SHUT)
        return () => stepCard(lone[0]!, plan, opened)
      }
    })
    expect(drawn.find('[data-side]').exists()).toBe(false)
  })
})

describe('when the card opens and closes', () => {
  test('opens for a reader who tabs onto a step, and points a screen reader at it', async () => {
    await graph().focus('cycles')
    const step = document.querySelector('.tr-dag [data-step="cycles"]')!
    expect(card()!.textContent).toContain('cycles')
    expect(step.getAttribute('aria-describedby')).toBe(card()!.id)
  })

  test('opens on a tap, which reaches the step with no pointer moving over it', async () => {
    await graph().point('targets', 'pointerdown')
    expect(card()!.querySelector('b')!.textContent).toBe('targets')
  })

  test('closes once the pointer has been away long enough to have meant it', async () => {
    const drawn = graph()
    await drawn.point('cycles')
    await drawn.leave()
    await after(SHUT)
    expect(card()).toBeNull()
  })

  test('stays open while the pointer rests on the card itself', async () => {
    const drawn = graph()
    await drawn.point('cycles')
    await drawn.leave()
    card()!.dispatchEvent(new Event('pointerenter'))
    await after(SHUT)
    expect(card()).not.toBeNull()
  })

  test('closes on Escape', async () => {
    const drawn = graph()
    await drawn.focus('cycles')
    await drawn.key('cycles', 'Escape')
    await after(SHUT)
    expect(card()).toBeNull()
  })
})
