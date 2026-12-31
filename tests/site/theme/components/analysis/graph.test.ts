// @vitest-environment happy-dom
import { DURATIONS } from '@tidemark/kit/drawing'
import { mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import * as analysis from '../../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import { AnalysisGraph } from '../../../../../docs/.vitepress/theme/components/analysis/graph.tsx'
import { LEAF, ROOT, controls, expanded, opening, told } from '../../../common/analysis/mounted.ts'
import { FRAME, after, test } from '../../../common/harness/mounting.ts'

const SUMMARY = analysis.by(analysis.STEPS, 'heights')!.process!.summary

const keyed = (): string[] =>
  mount(AnalysisGraph)
    .findAll('.tm-mark-key-name')
    .map(name => name.text())

describe('the key the drawing carries', () => {
  test('names every mark the graph uses, the fetch, and the two tides beside them', () => {
    expect(keyed()).toHaveLength(analysis.kinds().length + 1 + analysis.TIDES.length)
    expect(keyed()).toContain('a fetch')
    expect(keyed()).toContain('came from')
    expect(keyed()).toContain('ends up in')
  })

  test('names every mark it shows, so no dot stands with nothing to say', () => {
    expect(keyed().filter(said => said === '')).toStrictEqual([])
  })
})

describe('a run the command line plays', () => {
  test('rests a run still playing once a step is pressed', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const face = drawn.find('div:has(> svg.tr-dag)')
    await drawn.find('button[aria-label="Run the command"]').trigger('click')
    await face.find(`[data-step="${ROOT}"] .tr-dag-reach`).trigger('click')
    expect(face.find('svg').attributes('data-run')).toBe('0')
  })

  test('types nothing onto the line for a press that lands between the steps', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await drawn.find('div:has(> svg.tr-dag)').trigger('click')
    await after(DURATIONS.type * 20)
    expect(drawn.find<HTMLInputElement>('input').element.value).toBe('')
  })
})

describe('a graph standing where no card opens', () => {
  test('says which step a reader presses', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body, props: { cards: false } })
    await drawn.find(`[data-step="${LEAF}"] .tr-dag-reach`).trigger('click')
    expect(drawn.emitted('pressed')).toStrictEqual([[LEAF]])
  })
})

describe('a page opened at a step', () => {
  test.each([
    { search: `?step=${LEAF}`, typed: LEAF },
    { search: '?step=no-step', typed: '' },
    { search: '', typed: '' }
  ])('types $typed onto the line for an address reading $search', async ({ search, typed }) => {
    window.history.replaceState(null, '', `/methods/graph${search}`)
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await after(DURATIONS.type * (LEAF.length + 2))
    expect(drawn.find<HTMLInputElement>('input').element.value).toBe(typed)
  })
})

describe('the size the drawing stands at', () => {
  test('stands at its own size in a strip that scrolls sideways on a page', () => {
    const face = mount(AnalysisGraph).find('div:has(> svg.tr-dag)')
    expect(face.attributes('style')).toBe(`width: ${analysis.laid().width}px;`)
  })

  test('scales to the window that draws its own frame', () => {
    const face = mount(AnalysisGraph, { props: { windowed: true } }).find('div:has(> svg.tr-dag)')
    expect(face.attributes('style')).toBeUndefined()
  })
})

describe('reaching for a step in the expanded view', () => {
  test('types a step a reader presses onto the command line', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await controls(drawn, 'Expand')[0]!.trigger('click')
    await drawn.find('[data-step="heights"] .tr-dag-reach').trigger('click')
    expect(drawn.emitted('pressed')).toStrictEqual([['heights']])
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
