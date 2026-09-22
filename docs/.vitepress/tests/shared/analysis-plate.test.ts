import { describe, expect, it } from 'vitest'

import * as plate                         from '../../lib/shared/analysis-plate.ts'
import { GRAPH }                          from '../../lib/shared/analysis-schemas.ts'
import * as analysis                      from '../../lib/shared/analysis.ts'
import { CHAIN, DANGLING, GRAPHS, seats } from '../common/graphs.ts'

describe('the drawing itself', () => {
  it('draws a box and a reachable area for every step the package declares', () => {
    const drawn = plate.analysisGraph()
    expect(drawn.match(/tm-dag-box/gu)).toHaveLength(analysis.STEPS.length)
    expect(drawn.match(/tm-dag-reach/gu)).toHaveLength(analysis.STEPS.length)
  })

  it('lays a bar on the border each run leaves from and the one it lands on', () => {
    expect(plate.analysisGraph(analysis.laid(CHAIN)).match(/tm-dag-sill/gu))
      .toHaveLength(analysis.edges(CHAIN).length * 2)
  })

  it('draws no run for a read the graph holds no step for, rather than failing', () => {
    expect(plate.analysisGraph(analysis.laid(DANGLING)).match(/tm-dag-run/gu)).toHaveLength(1)
  })

})

describe('the color a run is drawn in', () => {
  it('holds the leaving color until the run is nearly down, so the turn falls at the arrival', () => {
    const stops = [...plate.analysisGraph(analysis.laid(CHAIN))
      .matchAll(/offset="([\d.]+)" stop-color="([^"]+)"/gu)]
    expect(stops.slice(0, 4).map(([, offset]) => Number(offset))).toEqual([0, 0.6, 0.9, 1])
    expect(stops[0]![2]).toBe(stops[1]![2])
    expect(stops[2]![2]).toBe(stops[3]![2])
  })

  it('never lets a run render as a filled shape, which a stroke-only path must not', () => {
    expect(plate.analysisGraph()).not.toMatch(/class="tm-dag-run"[^>]*fill="(?!none)/u)
  })

  it('carries the two groups the lighting writes into', () => {
    const drawn = plate.analysisGraph()
    expect(drawn).toContain(`class="${plate.WASH}"`)
    expect(drawn).toContain(`class="${plate.OVER}"`)
  })

  it('stands on the same plate every other drawing stands on', () => {
    expect(plate.analysisGraph()).toContain('class="tr tm-dag"')
  })

  it('draws a graph declaring no step without a length it could not measure', () => {
    expect(plate.analysisGraph(analysis.laid([]))).not.toContain('NaN')
  })

  it('carries no width of its own, so it scales to the column it sits in', () => {
    expect(plate.analysisGraph(analysis.laid(CHAIN))).not.toContain('max-width')
  })

  it('takes each step’s own sentence, so the package supplies the words', () => {
    expect(plate.analysisGraph(analysis.laid(CHAIN))).toContain('source: Returns the rows')
  })

  it('titles a step the package wrote no sentence for with its name alone', () => {
    const bare = analysis.laid([{ kind: 'object', name: 'silent', reads: [], says: '' }])
    expect(plate.analysisGraph(bare)).toContain('<title>silent</title>')
  })

  it('leaves every step reachable by keyboard, so a reader can hold one without a pointer', () => {
    expect(plate.analysisGraph().match(/tabindex="0"/gu)).toHaveLength(analysis.STEPS.length)
  })
})

describe('the tide a held step raises', () => {
  it('washes what it came from apart from what it ends up in', () => {
    const { plan }  = seats()
    const { under } = plate.tide('joined', plan)
    expect(under).toContain(analysis.ink('from'))
    expect(under).toContain(analysis.ink('into'))
  })

  it('washes one step at a time, so a step beside an ancestor is never tinted with it', () => {
    const { plan }  = seats()
    const { under } = plate.tide('left', plan)
    const washed    = [...under.matchAll(/x="([\d.]+)"/gu)].map(([, x]) => Number(x))
    const beside    = plan.at.get('right')!
    expect(analysis.kin('left', CHAIN).has('right')).toBe(false)
    expect(washed).not.toContainEqual(beside.left - GRAPH.lit.halo)
    expect(washed.length).toBeGreaterThan(0)
  })

  it('runs the waterline in the margins rather than across the row it marks', () => {
    const { plan } = seats()
    const { over } = plate.tide('joined', plan)
    expect(over).toContain('tm-dag-waterline')
    expect(over).not.toContain(`H${plan.at.get('joined')!.x}`)
  })

  it.each(GRAPHS)('keeps every wash inside the plate, on %s', (_, steps) => {
    const { plan } = seats(steps)
    for (const step of steps) {
      const { under } = plate.tide(step.name, plan)
      for (const [, x] of under.matchAll(/x="(-?[\d.]+)"/gu)) {
        expect(Number(x)).toBeGreaterThanOrEqual(0)
      }
    }
  })
})
