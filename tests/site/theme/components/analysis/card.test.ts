// @vitest-environment happy-dom
import { Card }             from '@tidemark/kit/chrome'
import { PAUSES }           from '@tidemark/kit/drawing'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as analysis     from '../../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import { stepCard }      from '../../../../../docs/.vitepress/theme/components/analysis/card.tsx'
import { AnalysisGraph } from '../../../../../docs/.vitepress/theme/components/analysis/graph.tsx'
import { after, test }   from '../../../common/harness/mounting.ts'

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

  test('sets the code in the step’s sentence as code, rather than printing its backticks', async () => {
    await graph().point('anchors')
    const said = card()!.querySelector('p')!
    expect(said.querySelector('code')!.textContent).toBe('Catalog.anchors')
    expect(said.textContent).not.toContain('`')
  })

  test('sets the step’s words in the color its mark takes as text, apart from its band’s hue', async () => {
    await graph().point('crossings')
    const mark = analysis.markOf(analysis.by(analysis.STEPS, 'crossings')!)
    expect(card()!.querySelector('b')!.style.color).toBe(analysis.word(mark))
    expect(analysis.word(mark)).not.toBe(analysis.ink(mark))
  })

  test('stands the step’s layer up the band, the tick of its own layer drawn long', async () => {
    await graph().point('looks')
    const staff = card()!.querySelector('[role="img"]')!
    expect(staff.getAttribute('aria-label')).toBe(`Layer 5 of ${analysis.laid().bands.length}`)
    expect([...staff.children].findIndex(tick => 'on' in (tick as HTMLElement).dataset)).toBe(4)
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
