// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as analysis     from '../../../../lib/shared/analysis/graph.ts'
import { PAUSES }        from '../../../../lib/shared/drawing/timing.ts'
import { stepCard }      from '../../../../theme/components/analysis/card.ts'
import { AnalysisGraph } from '../../../../theme/components/analysis/graph.ts'
import { Card }          from '../../../../theme/controls/card.ts'
import { after, test }   from '../../../common/harness/mounting.ts'

const SHUT = PAUSES.step

const card = (): HTMLElement | null => document.querySelector('.tm-step')

/**
 * The graph on an empty page, beside a way to point at a step, to tab onto
 * one, to press a key on one, and to leave the drawing.
 */
const graph = () => {
  const drawn = mount(AnalysisGraph, { attachTo: document.body })
  const at    = (name: string) => drawn.find(`.tm-dag-plate [data-step="${name}"]`)
  return {
    focus : (name: string) => at(name).trigger('focusin'),
    key   : (name: string, key: string) => at(name).trigger('keydown', { key }),
    leave : () => drawn.find('.tm-dag-plate').trigger('pointerleave'),
    point : (name: string, sent = 'pointermove') => at(name).find('.tm-dag-reach').trigger(sent)
  }
}

const row = (label: string): HTMLElement | undefined =>
  [...card()!.querySelectorAll<HTMLElement>('.tm-step-link')]
    .find(one => one.querySelector('.tm-step-label')!.textContent === label)

describe('the card a step opens', () => {
  test('opens in place of the browser’s own tooltip on the step a pointer falls inside', async () => {
    await graph().point('crossings')
    expect(card()!.getAttribute('role')).toBe('tooltip')
    expect(card()!.querySelector('.tm-step-sig b')!.textContent).toBe('crossings')
  })

  test('writes the step as its function, naming each step it reads as an argument', async () => {
    await graph().point('crossings')
    expect(card()!.querySelector('.tm-step-args')!.textContent).toBe('(stations, tracks)')
  })

  test('closes its band on the kind the step returns', async () => {
    await graph().point('catalog')
    expect(card()!.querySelector('.tm-step-tag')!.textContent).toBe('object')
  })

  test('sets the code in the step’s sentence as code, rather than printing its backticks', async () => {
    await graph().point('anchors')
    const said = card()!.querySelector('.tm-step-says')!
    expect(said.querySelector('code')!.textContent).toBe('Catalog.anchors')
    expect(said.textContent).not.toContain('`')
  })

  test('sets the step’s words in the color its mark takes as text, apart from its band’s hue', async () => {
    await graph().point('crossings')
    const mark = analysis.markOf(analysis.by(analysis.STEPS, 'crossings')!)
    expect(card()!.style.getPropertyValue('--tm-step-text')).toBe(analysis.word(mark))
    expect(analysis.word(mark)).not.toBe(analysis.ink(mark))
  })

  test('stands the step’s layer up the band, the tick of its own layer drawn long', async () => {
    await graph().point('looks')
    const staff = card()!.querySelector('.tm-step-staff')!
    expect(staff.getAttribute('aria-label')).toBe(`Layer 4 of ${analysis.laid().bands.length}`)
    expect([...staff.children].findIndex(tick => tick.classList.contains('on'))).toBe(3)
  })

})

describe('the well of the card', () => {
  test('names the steps a step reads and those reading it, beside how many lie each way', async () => {
    await graph().point('crossings')
    expect([...row('Reads')!.querySelectorAll('.tm-step-chip')].map(chip => chip.textContent))
      .toStrictEqual(['stations', 'tracks'])
    expect(row('Reads')!.querySelector('.tm-step-count .visually-hidden')!.textContent).toBe('3 steps above')
    expect(row('Read by')!.querySelector('.tm-step-count .visually-hidden')!.textContent)
      .toBe('6 steps below')
  })

  test('counts one step in the singular', async () => {
    const drawn = graph()
    await drawn.point('ground_tracks')
    expect(row('Read by')).toBeUndefined()
    expect(card()!.querySelector('.tm-step-link .tm-step-count')!.getAttribute('title'))
      .toMatch(/steps above$/u)
    await drawn.point('distances')
    expect(row('Read by')!.querySelector('.tm-step-count')!.getAttribute('title')).toBe('1 step below')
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
    expect(drawn.find('.tm-step-links').exists()).toBe(false)
  })
})

describe('when the card opens and closes', () => {
  test('opens for a reader who tabs onto a step, and points a screen reader at it', async () => {
    await graph().focus('cycles')
    const step = document.querySelector('.tm-dag-plate [data-step="cycles"]')!
    expect(card()!.textContent).toContain('cycles')
    expect(step.getAttribute('aria-describedby')).toBe(card()!.id)
  })

  test('opens on a tap, which reaches the step with no pointer moving over it', async () => {
    await graph().point('targets', 'pointerdown')
    expect(card()!.querySelector('.tm-step-sig b')!.textContent).toBe('targets')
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
