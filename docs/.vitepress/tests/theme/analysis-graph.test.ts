// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { OVER, WASH, analysisGraph } from '../../lib/shared/analysis-plate.ts'
import * as analysis                 from '../../lib/shared/analysis.ts'
import { AnalysisGraph, light }      from '../../theme/components/analysis-graph.ts'
import { mounted, test }             from '../common/mounting.ts'

const LEAF = analysis.STEPS.find(step => step.reads.length > 0)!.name
const ROOT = analysis.STEPS.find(step => step.reads.length === 0)!.name

type Marked = SVGElement

function plated(steps: readonly analysis.Step[] = analysis.STEPS): {
  drawn: SVGSVGElement, runs: Marked[], steps: Marked[], washed: () => string[]
} {
  document.body.innerHTML = analysisGraph(analysis.laid(steps))
  const drawn = document.body.querySelector('svg')!
  return {
    drawn,
    runs   : [...drawn.querySelectorAll<Marked>('.tm-dag-run')],
    steps  : [...drawn.querySelectorAll<Marked>('[data-step]')],
    washed : () => [WASH, OVER].map(pane => drawn.querySelector(`.${pane}`)!.innerHTML)
  }
}

const heldRuns = (runs: Marked[]): string[] =>
  runs.filter(run => run.dataset.near === '1').map(run => `${run.dataset.from}>${run.dataset.to}`)

const touching = (runs: Marked[], lit: ReadonlySet<string>): string[] =>
  runs.filter(run => lit.has(run.dataset.from!))
    .filter(run => lit.has(run.dataset.to!))
    .map(run => `${run.dataset.from}>${run.dataset.to}`)

const heldBy = (steps: Marked[]): string[] =>
  steps.filter(step => step.dataset.on === '1').map(step => step.dataset.step!)

const nearBy = (steps: Marked[]): string[] =>
  steps.filter(step => step.dataset.near === '1').map(step => step.dataset.step!)

const graph = () => {
  const drawn = mounted(AnalysisGraph)
  const plate = document.querySelector<HTMLElement>('.tm-dag-plate')!
  const step  = (name: string): Element => plate.querySelector(`[data-step="${name}"]`)!
  return { ...drawn, lit: () => plate.querySelector('svg')!.dataset.lit, plate, step }
}

const named = (): string[] =>
  [...(graph(), document.querySelectorAll('.tm-dag-key-name'))].map(name => name.textContent!)

describe('reaching for a step', () => {
  test('holds every step that one touches and sets the rest back', () => {
    const { drawn, steps } = plated()
    light(drawn, ROOT, analysis.laid())
    expect(drawn.dataset.lit).toBe('1')
    expect(nearBy(steps).toSorted()).toEqual([...analysis.kin(ROOT)].toSorted())
  })

  test('marks the one step a reader is actually on, and only that one', () => {
    const { drawn, steps } = plated()
    light(drawn, ROOT, analysis.laid())
    expect(heldBy(steps)).toEqual([ROOT])
  })

  test('holds a run only where it touches the step at both ends', () => {
    const { drawn, runs } = plated()
    light(drawn, LEAF, analysis.laid())
    expect(heldRuns(runs)).toEqual(touching(runs, analysis.kin(LEAF)))
  })

  test('reads what a step touches from the graph it was handed, not the shipped one', () => {
    const fewer = analysis.STEPS.filter(step => step.name !== 'targets')
    const { drawn, steps } = plated(fewer)
    light(drawn, ROOT, analysis.laid(fewer))
    expect(nearBy(steps)).not.toContain('targets')
  })

  test('raises the tide behind it, washing under the drawing and ruling over it', () => {
    const { drawn, washed } = plated()
    light(drawn, ROOT, analysis.laid())
    const [under, over] = washed()
    expect(under).toContain('tm-dag-tint')
    expect(over).toContain('tm-dag-waterline')
  })
})

describe('leaving the drawing', () => {
  test('sets every step and run back rather than leaving the last one lit', () => {
    const { drawn, runs, steps } = plated()
    light(drawn, ROOT, analysis.laid())
    light(drawn, null, analysis.laid())
    expect(drawn.dataset.lit).toBe('0')
    expect(nearBy(steps)).toHaveLength(steps.length)
    expect(heldRuns(runs)).toHaveLength(runs.length)
    expect(heldBy(steps)).toEqual([])
  })

  test('lets the tide back out', () => {
    const { drawn, washed } = plated()
    light(drawn, ROOT, analysis.laid())
    light(drawn, null, analysis.laid())
    expect(washed()).toEqual(['', ''])
  })
})

describe('the key the drawing carries', () => {
  test('names every mark the graph uses and the two tides beside them', () => {
    expect(named()).toHaveLength(analysis.kinds().length + analysis.TIDES.length)
    expect(named()).toContain('came from')
    expect(named()).toContain('ends up in')
  })

  test('names every mark it shows, so no dot stands with nothing to say', () => {
    for (const said of named()) expect(said).not.toBe('')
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
