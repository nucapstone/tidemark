// @vitest-environment happy-dom
import { DURATIONS, PAUSES } from '@tidemark/kit/drawing'
import { mount }             from '@vue/test-utils'
import { describe, expect }  from 'vitest'

import * as plate               from '../../../../../docs/.vitepress/lib/shared/analysis/plate.ts'
import * as analysis            from '../../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import { AnalysisGraph, light } from '../../../../../docs/.vitepress/theme/components/analysis/graph.tsx'
import { controls }             from '../../../common/analysis/mounted.ts'
import { after, test }          from '../../../common/harness/mounting.ts'

const LEAF = analysis.STEPS.find(step => step.reads.length > 0)!.name
/**
 * The shipped graph with `targets` reading nothing, so it is still drawn but no
 * longer kin to the root.
 */
const LOOSE = analysis.STEPS.map(step => step.name === 'targets' ? { ...step, reads: [] } : step)
const ROOT  = analysis.STEPS.find(step => step.reads.length === 0)!.name

const flagged = (marks: SVGElement[], flag: 'near' | 'on'): SVGElement[] =>
  marks.filter(mark => mark.dataset[flag] === '1')

/**
 * The component on an empty page, beside a way to reach a step and a read of
 * whether it is lit.
 */
const graph = () => {
  const face = mount(AnalysisGraph).find('div:has(> svg.tr-dag)')
  return {
    face : face,
    lit  : () => face.find('svg').attributes('data-lit'),
    step : (name: string) => face.find(`[data-step="${name}"]`)
  }
}

const joined = (edge: SVGElement): string => `${edge.dataset.from}>${edge.dataset.to}`

const keyed = (): string[] => mount(AnalysisGraph).findAll('.tm-mark-key-name').map(name => name.text())

const named = (step: SVGElement): string => step.dataset.step!

/**
 * The graph drawn from `steps` onto an empty page, beside a way to hold a step
 * on it through that same layout and a read of what each pane of the tide
 * holds.
 */
function plated(steps: readonly analysis.Step[] = analysis.STEPS): {
  drawn  : SVGSVGElement,
  edges  : SVGElement[],
  hold   : (name: string | null) => void,
  steps  : SVGElement[],
  washed : () => string[]
} {
  const plan              = analysis.laid(steps)
  document.body.innerHTML = plate.analysisGraph(plan)
  const drawn             = document.body.querySelector('svg')!
  return {
    drawn  : drawn,
    edges  : [...drawn.querySelectorAll<SVGElement>('.tr-dag-edge')],
    hold   : name => { light(drawn, name, plan) },
    steps  : [...drawn.querySelectorAll<SVGElement>('[data-step]')],
    washed : () => [plate.WASH, plate.OVER].map(pane => drawn.querySelector(`[data-tide="${pane}"]`)!.innerHTML)
  }
}

const touching = (edges: SVGElement[], lit: ReadonlySet<string>): string[] =>
  edges.filter(edge => lit.has(edge.dataset.from!) && lit.has(edge.dataset.to!)).map(joined)

describe('reaching for a step', () => {
  test('holds every step that one touches and sets the rest back', () => {
    const { drawn, hold, steps } = plated()
    hold(ROOT)
    expect(drawn.dataset.lit).toBe('1')
    expect(flagged(steps, 'near').map(named).toSorted()).toEqual([...analysis.kin(ROOT)].toSorted())
  })

  test('marks the one step a reader is actually on, and only that one', () => {
    const { hold, steps } = plated()
    hold(ROOT)
    expect(flagged(steps, 'on').map(named)).toEqual([ROOT])
  })

  test('holds an edge only where it touches the step at both ends', () => {
    const { edges, hold } = plated()
    hold(LEAF)
    expect(flagged(edges, 'near').map(joined)).toEqual(touching(edges, analysis.kin(LEAF)))
  })

  test('reads what a step touches from the graph it was handed, not the shipped one', () => {
    const { hold, steps } = plated(LOOSE)
    hold(ROOT)
    expect(flagged(steps, 'near').map(named)).not.toContain('targets')
  })

  test('raises the tide behind it, washing under the drawing and ruling over it', () => {
    const { hold, washed } = plated()
    hold(ROOT)
    const [under, over] = washed()
    expect(under).toContain('tr-dag-tint')
    expect(over).toContain('tr-dag-waterline')
  })
})

describe('the fetches a held step reads behind', () => {
  test('lights each fetch feeding a step the held one touches, and sets every other fetch back', () => {
    const { drawn, hold } = plated()
    hold('samples')
    const near = [...drawn.querySelectorAll<SVGElement>('[data-fetch]')]
      .filter(box => box.dataset.near === '1')
      .map(box => box.dataset.fetch)
    expect(near).toStrictEqual(['tidemark fetch coast', 'tidemark fetch swot'])
  })

  test('lights a feed only where its fetch and its step both stand lit', () => {
    const { drawn, hold } = plated()
    hold('geoid')
    const lit = [...drawn.querySelectorAll<SVGElement>('.tr-dag-feed')]
      .filter(feed => feed.dataset.near === '1')
      .map(joined)
    expect(lit).toStrictEqual(['tidemark fetch geoid>geoid'])
  })
})

describe('leaving the drawing', () => {
  test('sets every step and edge back rather than leaving the last one lit', () => {
    const { drawn, edges, hold, steps } = plated()
    hold(ROOT)
    hold(null)
    expect(drawn.dataset.lit).toBe('0')
    expect(flagged(steps, 'near')).toHaveLength(steps.length)
    expect(flagged(edges, 'near')).toHaveLength(edges.length)
    expect(flagged(steps, 'on')).toEqual([])
  })

  test('lets the tide back out', () => {
    const { hold, washed } = plated()
    hold(ROOT)
    hold(null)
    expect(washed()).toEqual(['', ''])
  })
})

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

describe('the step a pointer fell inside', () => {
  test('lights the step a pointer falls inside', async () => {
    const drawn = graph()
    await drawn.step(ROOT).trigger('pointermove')
    expect(drawn.lit()).toBe('1')
  })

  test('lights nothing where a pointer lands on the plate between the steps', async () => {
    const drawn = graph()
    await drawn.face.trigger('pointermove')
    expect(drawn.lit()).not.toBe('1')
  })
})

describe('reaching a step with the keyboard', () => {
  test('lights a step reached by focus, and sets it back once focus leaves', async () => {
    const drawn = graph()
    await drawn.step(ROOT).trigger('focusin')
    expect(drawn.lit()).toBe('1')
    await drawn.step(ROOT).trigger('focusout')
    expect(drawn.lit()).toBe('0')
  })
})

describe('a run the command line plays', () => {
  test('rests the drawing once it has held its last step, and hands the lighting back', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const face  = drawn.find('div:has(> svg.tr-dag)')
    await drawn.find('input').setValue('catalog')
    await drawn.find('button[aria-label="Run the command"]').trigger('click')
    expect(face.find('svg').attributes('data-run')).toBe('1')
    await after(DURATIONS.compute + PAUSES.run)
    expect(face.find('svg').attributes('data-run')).toBe('0')
    await face.find(`[data-step="${ROOT}"]`).trigger('pointermove')
    expect(face.find('svg').attributes('data-lit')).toBe('1')
  })

  test('sets aside the lighting of a step reached before it, letting the tide back out', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const face  = drawn.find('div:has(> svg.tr-dag)')
    await face.find(`[data-step="${ROOT}"]`).trigger('pointermove')
    expect(face.find('svg').attributes('data-lit')).toBe('1')
    await drawn.find('button[aria-label="Run the command"]').trigger('click')
    expect(face.find('svg').attributes('data-lit')).toBe('0')
    expect(face.find(`[data-tide="${plate.WASH}"]`).element.innerHTML).toBe('')
  })

  test('lights no step a pointer reaches while the run plays', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const face  = drawn.find('div:has(> svg.tr-dag)')
    await drawn.find('button[aria-label="Run the command"]').trigger('click')
    await face.find(`[data-step="${ROOT}"]`).trigger('pointermove')
    expect(face.find('svg').attributes('data-lit')).not.toBe('1')
  })

  test('rests a run still playing once a step is pressed', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    const face  = drawn.find('div:has(> svg.tr-dag)')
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
  test('lights a step a reader reaches without opening its card or naming a mark for one', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body, props: { cards: false } })
    await drawn.find(`[data-step="${ROOT}"]`).trigger('pointermove')
    await after(PAUSES.step)
    expect(drawn.find('svg.tr-dag').attributes('data-lit')).toBe('1')
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull()
    expect(drawn.find(`[data-step="${ROOT}"]`).attributes('aria-describedby')).toBeUndefined()
  })

  test('says which step a reader presses', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body, props: { cards: false } })
    await drawn.find(`[data-step="${LEAF}"] .tr-dag-reach`).trigger('click')
    expect(drawn.emitted('pressed')).toStrictEqual([[LEAF]])
  })
})

describe('a page opened at a step', () => {
  test.each([
    { search: `?step=${LEAF}`,  typed: LEAF },
    { search: '?step=no-step',  typed: ''   },
    { search: '',               typed: ''   }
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
  test.each(['pointermove', 'focusin'])('opens no card on a step a reader reaches by %s, still lighting it', async reached => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await controls(drawn, 'Expand')[0]!.trigger('click')
    await drawn.find('[data-step="heights"]').trigger(reached)
    expect(drawn.find('svg.tr-dag').attributes('data-lit')).toBe('1')
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    expect(drawn.find('[data-step="heights"]').attributes('aria-describedby')).toBeUndefined()
  })

  test('closes the card a step holds open as the graph expands', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await drawn.find('[data-step="heights"]').trigger('pointermove')
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull()
    await controls(drawn, 'Expand')[0]!.trigger('click')
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
  })

  test('types a step a reader presses onto the command line', async () => {
    const drawn = mount(AnalysisGraph, { attachTo: document.body })
    await controls(drawn, 'Expand')[0]!.trigger('click')
    await drawn.find('[data-step="heights"] .tr-dag-reach').trigger('click')
    expect(drawn.emitted('pressed')).toStrictEqual([['heights']])
  })
})
