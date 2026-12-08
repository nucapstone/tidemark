// @vitest-environment happy-dom
import { DURATIONS, PAUSES } from '@tidemark/kit/drawing'
import { mount }             from '@vue/test-utils'
import { describe, expect }  from 'vitest'
import { defineComponent }   from 'vue'

import * as plate      from '../../../../../docs/.vitepress/lib/shared/analysis/plate.ts'
import * as analysis   from '../../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import { Run }         from '../../../../../docs/.vitepress/theme/components/analysis/run.tsx'
import { after, test } from '../../../common/harness/mounting.ts'

const PLAN  = analysis.laid()

/**
 * A run on an empty page beside the drawing it stages, with a way to read
 * where each step and edge stands and which bands the command line lays.
 */
function running() {
  const run               = new Run(() => PLAN)
  document.body.innerHTML = plate.analysisGraph(PLAN)
  const drawn             = document.body.querySelector('svg')!
  const bands             = mount(defineComponent({ setup: () => () => run.bands() }))
  return {
    bands  : async () => {
      await bands.vm.$forceUpdate()
      return bands.findAll('i').map(band => band.attributes('data-stage'))
    },
    edges  : () => [...drawn.querySelectorAll<SVGElement>('.tr-dag-edge[data-run="lit"]')]
      .map(edge => `${edge.dataset.from}>${edge.dataset.to}`),
    inks   : () => bands.findAll('i').map(band => band.element.style.getPropertyValue('--tm-hue')),
    run    : run,
    staged : () => {
      run.staged(drawn)
      return Object.fromEntries([...drawn.querySelectorAll<SVGElement>('[data-step]')]
        .map(step => [step.dataset.step!, step.dataset.run]))
    },
    svg    : drawn
  }
}

describe('a run of the graph', () => {
  test('computes the first step at once, and every other step after it waits its turn', () => {
    const { run, staged } = running()
    run.start('cycles')
    expect(staged()).toMatchObject({ catalog: 'now', cycles: 'due', tracks: 'due', stations: 'out' })
  })

  test('moves on one step for every step’s computing time', async () => {
    const { run, staged } = running()
    run.start('cycles')
    await after(DURATIONS.compute)
    expect(staged()).toMatchObject({ catalog: 'done', cycles: 'due', parts: 'now', tracks: 'due' })
  })

  test('holds its last step computed for a moment before it rests', async () => {
    const { run, staged } = running()
    run.start('cycles')
    await after(DURATIONS.compute * analysis.runOf(PLAN, 'cycles').length)
    expect(staged()).toMatchObject({ catalog: 'done', cycles: 'done', tracks: 'done' })
    expect(run.open.value).toBe(true)
    await after(PAUSES.run)
    expect(run.open.value).toBe(false)
  })

  test('clears every mark and band once it rests, so the drawing and line read as before', async () => {
    const { bands, run, staged, svg } = running()
    run.start('cycles')
    run.rest()
    expect(Object.values(staged())).toStrictEqual(PLAN.steps.map(() => ''))
    expect(svg.dataset.run).toBe('0')
    expect(await bands()).toStrictEqual([])
  })

  test('drops the hold of a run still holding for the new one it is asked to start', async () => {
    const { run } = running()
    run.start('cycles')
    await after(DURATIONS.compute * analysis.runOf(PLAN, 'cycles').length)
    run.start('cycles')
    await after(PAUSES.run)
    expect(run.open.value).toBe(true)
  })

})

describe('what a run lays on the drawing and the line', () => {
  test('lights an edge once the step it reaches has started computing', async () => {
    const { edges, run, staged } = running()
    run.start('cycles')
    staged()
    expect(edges()).toStrictEqual([])
    await after(DURATIONS.compute)
    staged()
    expect(edges()).toStrictEqual(['catalog>parts'])
  })

  test('lays one band for every step it computes, each filling as its step computes', async () => {
    const { bands, run } = running()
    run.start('cycles')
    await after(DURATIONS.compute)
    expect(await bands()).toStrictEqual(['done', 'now', 'due', 'due'])
  })

  test('fills each band in the hue of the step it stands for', async () => {
    const { bands, inks, run } = running()
    run.start('cycles')
    await bands()
    expect(inks()).toStrictEqual(analysis.runOf(PLAN, 'cycles')
      .map(name => analysis.inkOf(analysis.by(PLAN.steps, name)!)))
  })

  test('drops a run still playing for the new one it is asked to start', async () => {
    const { run, staged } = running()
    run.start('cycles')
    await after(DURATIONS.compute)
    run.start('catalog')
    expect(staged()).toMatchObject({ catalog: 'now', tracks: 'out' })
  })
})

describe('the fetches a run sets back', () => {
  test('sets back each fetch feeding no step it computes, and clears the mark once it rests', () => {
    const { run, staged, svg } = running()
    const fetches              = () => Object.fromEntries([...svg.querySelectorAll<SVGElement>('[data-fetch]')]
      .map(box => [box.dataset.fetch!, box.dataset.run]))
    run.start('cycles')
    staged()
    expect(fetches()).toStrictEqual({
      'tidemark fetch coast'  : 'out',
      'tidemark fetch gauges' : 'out',
      'tidemark fetch geoid'  : 'out',
      'tidemark fetch gnss'   : 'out',
      'tidemark fetch swot'   : '',
      'tidemark fetch tides'  : 'out'
    })
    run.rest()
    staged()
    expect(Object.values(fetches())).toStrictEqual(PLAN.fetches.map(() => ''))
  })
})
