// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { OVER, WASH, analysisGraph } from '../../lib/shared/analysis-plate.ts'
import * as analysis                 from '../../lib/shared/analysis.ts'
import { AnalysisGraph, light }      from '../../theme/components/analysis-graph.ts'
import { mounted, test }             from '../common/mounting.ts'

const LEAF = analysis.STEPS.find(step => step.reads.length > 0)!.name
const ROOT = analysis.STEPS.find(step => step.reads.length === 0)!.name

type Marked = SVGElement

/**
 * The graph drawn from `steps` onto an empty page, beside a way to hold a
 * step on it through that same layout and a read of what each pane of the
 * tide holds.
 */
function plated(steps: readonly analysis.Step[] = analysis.STEPS): {
  drawn  : SVGSVGElement,
  hold   : (name: string | null) => void,
  runs   : Marked[],
  steps  : Marked[],
  washed : () => string[]
} {
  const plan = analysis.laid(steps)
  document.body.innerHTML = analysisGraph(plan)
  const drawn = document.body.querySelector('svg')!
  return {
    drawn  : drawn,
    hold   : name => { light(drawn, name, plan) },
    runs   : [...drawn.querySelectorAll<Marked>('.tm-dag-run')],
    steps  : [...drawn.querySelectorAll<Marked>('[data-step]')],
    washed : () => [WASH, OVER].map(pane => drawn.querySelector(`.${pane}`)!.innerHTML)
  }
}

const flagged = (marks: Marked[], flag: 'near' | 'on'): Marked[] =>
  marks.filter(mark => mark.dataset[flag] === '1')

const joined = (run: Marked): string => `${run.dataset.from}>${run.dataset.to}`

const named = (step: Marked): string => step.dataset.step!

const touching = (runs: Marked[], lit: ReadonlySet<string>): string[] =>
  runs.filter(run => lit.has(run.dataset.from!) && lit.has(run.dataset.to!)).map(joined)

const graph = () => {
  const drawn = mounted(AnalysisGraph)
  const plate = document.querySelector<HTMLElement>('.tm-dag-plate')!
  const step  = (name: string): Element => plate.querySelector(`[data-step="${name}"]`)!
  return { ...drawn, lit: () => plate.querySelector('svg')!.dataset.lit, plate, step }
}

const keyed = (): string[] =>
  [...(graph(), document.querySelectorAll('.tm-dag-key-name'))].map(name => name.textContent!)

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

  test('holds a run only where it touches the step at both ends', () => {
    const { hold, runs } = plated()
    hold(LEAF)
    expect(flagged(runs, 'near').map(joined)).toEqual(touching(runs, analysis.kin(LEAF)))
  })

  test('reads what a step touches from the graph it was handed, not the shipped one', () => {
    const fewer = analysis.STEPS.filter(step => step.name !== 'targets')
    const { hold, steps } = plated(fewer)
    hold(ROOT)
    expect(flagged(steps, 'near').map(named)).not.toContain('targets')
  })

  test('raises the tide behind it, washing under the drawing and ruling over it', () => {
    const { hold, washed } = plated()
    hold(ROOT)
    const [under, over] = washed()
    expect(under).toContain('tm-dag-tint')
    expect(over).toContain('tm-dag-waterline')
  })
})

describe('leaving the drawing', () => {
  test('sets every step and run back rather than leaving the last one lit', () => {
    const { drawn, hold, runs, steps } = plated()
    hold(ROOT)
    hold(null)
    expect(drawn.dataset.lit).toBe('0')
    expect(flagged(steps, 'near')).toHaveLength(steps.length)
    expect(flagged(runs, 'near')).toHaveLength(runs.length)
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
  test('names every mark the graph uses and the two tides beside them', () => {
    expect(keyed()).toHaveLength(analysis.kinds().length + analysis.TIDES.length)
    expect(keyed()).toContain('came from')
    expect(keyed()).toContain('ends up in')
  })

  test('names every mark it shows, so no dot stands with nothing to say', () => {
    for (const said of keyed()) expect(said).not.toBe('')
  })

  test('draws the graph itself beside the key', () => {
    expect(graph().plate.querySelector('.tm-dag-box')).not.toBeNull()
  })
})

describe('the step a pointer fell inside', () => {
  test('lights the step a pointer falls inside', async () => {
    const drawn = graph()
    await drawn.fire(drawn.step(ROOT), 'pointermove')
    expect(drawn.lit()).toBe('1')
  })

  test('lights nothing where a pointer lands on the plate between the steps', async () => {
    const drawn = graph()
    await drawn.fire(drawn.plate, 'pointermove')
    expect(drawn.lit()).not.toBe('1')
  })
})

describe('reaching a step with the keyboard', () => {
  test('lights a step reached by focus, and sets it back once focus leaves', async () => {
    const drawn = graph()
    await drawn.fire(drawn.step(ROOT), 'focusin')
    expect(drawn.lit()).toBe('1')
    await drawn.fire(drawn.step(ROOT), 'focusout')
    expect(drawn.lit()).toBe('0')
  })
})
