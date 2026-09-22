import { describe, expect } from 'vitest'

import * as analysis              from '../../lib/shared/analysis.ts'
import { OVER, WASH }             from '../../lib/shared/analysis-plate.ts'
import { AnalysisGraph, light }   from '../../theme/components/analysis-graph.ts'
import { mounted, test, through } from '../common/mounting.ts'

/** One mark on the drawing, which the lighting reads and writes through its dataset. */
type Marked = { dataset: Record<string, string | undefined> }

/** The step the shipped graph gets from outside itself, which several checks hold. */
const ROOT = analysis.STEPS.find(step => step.reads.length === 0)!.name

/** A step reading another, which is what proves a run is held only at both ends. */
const LEAF = analysis.STEPS.find(step => step.reads.length > 0)!.name

/** The drawing as the lighting reads it, with no browser behind it to hold one. */
function plated(steps: readonly analysis.Step[] = analysis.STEPS): {
  drawn: SVGSVGElement, runs: Marked[], steps: Marked[], washed: () => string[]
} {
  const marked = steps.map(step => ({ dataset: { step: step.name } }))
  const ran    = analysis.edges(steps).map(run => ({ dataset: { from: run.from, to: run.to } }))
  const panes  = { [OVER]: { innerHTML: '' }, [WASH]: { innerHTML: '' } }
  const drawn  = {
    dataset          : {} as Record<string, string | undefined>,
    querySelector    : (selector: string) => panes[selector.slice(1) as keyof typeof panes],
    querySelectorAll : (selector: string) => (selector === '[data-step]' ? marked : ran)
  }
  return {
    drawn  : drawn as unknown as SVGSVGElement,
    runs   : ran,
    steps  : marked,
    washed : () => [panes[WASH].innerHTML, panes[OVER].innerHTML]
  }
}

/** Every run the lighting held, named by the pair it joins. */
const heldRuns = (runs: Marked[]): string[] =>
  runs.filter(run => run.dataset.near === '1').map(run => `${run.dataset.from}>${run.dataset.to}`)

/** Every run whose two ends both stand inside the lit set, which is what should be held. */
const touching = (runs: Marked[], lit: ReadonlySet<string>): string[] =>
  runs.filter(run => lit.has(run.dataset.from!))
    .filter(run => lit.has(run.dataset.to!))
    .map(run => `${run.dataset.from}>${run.dataset.to}`)

const heldBy = (steps: Marked[]): string[] =>
  steps.filter(step => step.dataset.on === '1').map(step => step.dataset.step!)

const nearBy = (steps: Marked[]): string[] =>
  steps.filter(step => step.dataset.near === '1').map(step => step.dataset.step!)

/** Drives a pointer onto whatever `target` stands for, twice, and counts the renders. */
const twice = (target: unknown): number => {
  const map   = mounted(AnalysisGraph, {}, {})
  const plate = through(map.draw()).find(node =>
    (node.props?.class as string | undefined) === 'tm-dag-plate')!
  const move  = plate.props.onPointermove as (event: unknown) => void
  move({ target })
  move({ target })
  return through(map.draw()).length
}

/** A fresh render of the whole component, which the key and the pointer both read. */
const rendered = () => mounted(AnalysisGraph, {}, {}).draw()

/** Every name the key carries, which is one per mark the drawing actually uses. */
const named = (): string[] => through(rendered())
  .filter(node => (node.props?.class as string | undefined) === 'tm-dag-key-name')
  .map(node => node.children as unknown as string)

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
    const plate = through(rendered()).find(node =>
      (node.props?.class as string | undefined) === 'tm-dag-plate')!
    expect(plate.props.innerHTML as string).toContain('tm-dag-box')
  })
})

describe('the step a pointer fell inside', () => {
  test('survives a pointer over a step with no drawing behind it', () => {
    expect(twice({ closest: () => ({ dataset: { step: ROOT } }) })).toBeGreaterThan(0)
  })

  test('survives a pointer that landed on no step at all', () => {
    expect(twice({ closest: () => null })).toBeGreaterThan(0)
  })
})

describe('reaching a step with the keyboard', () => {
  test('wires focus to the handlers a pointer uses, so a step lights either way', () => {
    const plate = through(rendered()).find(node =>
      (node.props?.class as string | undefined) === 'tm-dag-plate')!
    expect(plate.props.onFocusin).toBe(plate.props.onPointermove)
    expect(plate.props.onFocusout).toBe(plate.props.onPointerleave)
  })
})
