import { describe, expect, it } from 'vitest'

import { GRAPH }     from '../../../../docs/.vitepress/lib/shared/analysis/schemas.ts'
import * as analysis from '../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import { SLOTS }     from '../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import * as graphs   from '../../common/analysis/graphs.ts'

const kinded = (kind: string): analysis.Step[] => analysis.STEPS.filter(step => step.kind === kind)

const depths = (plan: analysis.Laid): Map<string, number> =>
  new Map([...plan.at].map(([name, seat]) => [name, seat.depth]))

const middle = (plan: analysis.Laid, name: string): number => plan.at.get(name)!.y + plan.at.get(name)!.h / 2

const every = new Set(analysis.STEPS.map(step => step.name))

describe('what the package writes for the drawing', () => {
  it.for(analysis.STEPS)('carries every field the drawing reads on $name, so a rename fails here', step => {
    expect(Object.keys(step).toSorted()).toEqual(['kind', 'name', 'process', 'promises', 'reads', 'says'])
  })

  it('carries the promises of each table’s check, and none for a step returning an object', () => {
    expect(kinded('table').filter(step => !step.promises?.sentences.length)).toStrictEqual([])
    expect(kinded('object').filter(step => step.promises !== null)).toStrictEqual([])
  })

  it.for(analysis.STEPS)('carries the process $name declares, with a summary', step => {
    expect(step.process?.summary).toBeTruthy()
  })

  it('names a fetch behind each step taking a snapshot of what a fetch writes', () => {
    expect(Object.fromEntries(analysis.fetches().map(fetch => [fetch.name, fetch.feeds]))).toStrictEqual({
      'tidemark fetch coast'  : ['samples'],
      'tidemark fetch gauges' : ['series'],
      'tidemark fetch geoid'  : ['geoid'],
      'tidemark fetch gnss'   : ['gnss'],
      'tidemark fetch swot'   : ['parts', 'samples'],
      'tidemark fetch tides'  : ['ec2015', 'gomofs', 'predictions']
    })
  })
})

describe('the columns a graph falls into', () => {
  it('puts a step one column past the deepest step it reads', () => {
    expect(Object.fromEntries(depths(analysis.laid(graphs.CHAIN))))
      .toEqual({ fitted: 3, joined: 2, left: 1, right: 1, source: 0 })
  })

  it.each(graphs.GRAPHS)('sets every step of %s right of every step it reads', (_, steps) => {
    const { at } = analysis.laid(steps)
    expect(analysis.edges(steps).filter(edge => at.get(edge.to)!.left <= at.get(edge.from)!.right)).toStrictEqual([])
  })

  it.each(graphs.GRAPHS)('holds every step of %s in exactly one column', (_, steps) => {
    expect(analysis.laid(steps)
      .columns.flat()
      .map(step => step.name)
      .toSorted())
      .toEqual(steps.map(step => step.name).toSorted())
  })

  it('seats a step whose read names no step the graph holds rather than dropping it', () => {
    expect(analysis.laid(graphs.DANGLING).at.has('after')).toBe(true)
  })

  it.each(graphs.GRAPHS)('lays %s out the same way every time', (_, steps) => {
    expect(analysis.laid(steps)).toStrictEqual(analysis.laid([...steps]))
  })

  it('stands each fetch in a column of its own ahead of every step, feeding each step naming it', () => {
    const plan = analysis.laid(graphs.FETCHED)
    const left = Math.min(...plan.steps.map(step => plan.at.get(step.name)!.left))
    const seats = plan.fetches.map(fetch => plan.at.get(fetch.name)!)
    expect(seats.map(seat => seat.depth)).toStrictEqual(seats.map(() => -1))
    expect(Math.max(...seats.map(seat => seat.right))).toBeLessThan(left)
    expect(plan.feeds).toStrictEqual([
      { from: 'tidemark fetch coast', to: 'samples' },
      { from: 'tidemark fetch swot', to: 'parts' },
      { from: 'tidemark fetch swot', to: 'samples' }
    ])
  })

  it('stands no fetch column ahead of a graph whose steps name no fetch', () => {
    const plan = analysis.laid(graphs.CHAIN)
    expect(plan.fetches).toStrictEqual([])
    expect(plan.at.get('source')!.left).toBe(GRAPH.plate.edge)
  })
})

describe('where each box stands in its column', () => {
  it.each(graphs.GRAPHS)('keeps every box of %s the gap clear of the next in its column', (_, steps) => {
    expect(graphs.crowded(analysis.laid(steps))).toStrictEqual([])
  })

  it('sets a step level with the middle of the column it alone feeds', () => {
    const plan    = analysis.laid(graphs.FANNED)
    const readers = analysis.readers('root', graphs.FANNED)
    expect(middle(plan, 'root')).toBeCloseTo(readers.reduce((sum, one) => sum + middle(plan, one), 0) / readers.length)
  })

  it('keeps every box of the package’s graph clear of the others with every step open', () => {
    expect(graphs.crowded(analysis.laid(analysis.STEPS, GRAPH, { opened: every }))).toStrictEqual([])
  })

  it('opens a step to the width an open box takes and the height of its process, pushing the others apart', () => {
    const shut = analysis.laid(graphs.FETCHED)
    const open = analysis.laid(graphs.FETCHED, GRAPH, { opened: new Set(['heights']) })
    expect(open.at.get('heights')!.w).toBe(GRAPH.open.width)
    expect(open.at.get('heights')!.h).toBe(GRAPH.box.height + open.sheets.get('heights')!.height)
    expect(open.width).toBeGreaterThan(shut.width)
    expect(graphs.crowded(open)).toStrictEqual([])
  })

  it('leaves a step declaring no process shut, however a reader asks', () => {
    const plan = analysis.laid(graphs.CHAIN, GRAPH, { opened: new Set(['joined']) })
    expect(plan.sheets.size).toBe(0)
    expect(plan.at.get('joined')!.h).toBe(GRAPH.box.height)
  })
})

describe('each box of the expanded view', () => {
  it('sets each closed box of the expanded view at its width and the height of its summary, keeping the boxes clear', () => {
    const plan = analysis.laid(analysis.STEPS, GRAPH, { told: true })
    expect(plan.told.size).toBe(analysis.STEPS.length)
    expect(plan.steps.map(step => plan.at.get(step.name)!.w)).toStrictEqual(plan.steps.map(() => GRAPH.told.width))
    expect(plan.steps.map(step => plan.at.get(step.name)!.h))
      .toStrictEqual(plan.steps.map(step => GRAPH.box.height + plan.told.get(step.name)!.height))
    expect(graphs.crowded(plan)).toStrictEqual([])
  })

  it('opens a step of the expanded view to its process, leaving the rest telling their summaries', () => {
    const plan = analysis.laid(graphs.FETCHED, GRAPH, { opened: new Set(['heights']), told: true })
    expect(plan.at.get('heights')!.w).toBe(GRAPH.open.width)
    expect(plan.at.get('heights')!.h).toBe(GRAPH.box.height + plan.sheets.get('heights')!.height)
    expect(plan.at.get('parts')!.h).toBe(GRAPH.box.height + plan.told.get('parts')!.height)
  })

  it('tells no summary for a step declaring no process, nor outside the expanded view', () => {
    expect(analysis.laid(graphs.CHAIN, GRAPH, { told: true }).told.size).toBe(0)
    expect(analysis.laid(graphs.FETCHED).told.size).toBe(0)
  })
})

describe('the plate the steps are laid on', () => {
  it('makes a box wide enough for the longest identifier the graph declares', () => {
    const long = analysis.laid(graphs.lone('a_very_long_step_name'))
    expect(long.width).toBeGreaterThan(analysis.laid(graphs.lone('a')).width)
  })

  it('grows wider with each further column rather than by a width written down', () => {
    expect(analysis.laid(graphs.CHAIN).width).toBeGreaterThan(analysis.laid(graphs.lone('one')).width)
  })

  it('lays the plate from the record it is given', () => {
    const spaced = { ...GRAPH, columns: { gap: GRAPH.columns.gap * 2 } }
    expect(analysis.laid(graphs.CHAIN, spaced).width).toBeGreaterThan(analysis.laid(graphs.CHAIN).width)
  })

  it.each(graphs.GRAPHS)('keeps every box of %s inside the plate it sized', (_, steps) => {
    const plan = analysis.laid(steps)
    expect([...plan.at.values()]
      .filter(seat => Math.min(seat.left, seat.y, plan.width - seat.right, plan.height - seat.y - seat.h) < 0)).toStrictEqual([])
  })

  it.each(graphs.GRAPHS)('lifts the topmost box of %s onto the plate’s margin', (_, steps) => {
    const plan = analysis.laid(steps)
    expect(Math.min(...[...plan.at.values()].map(seat => seat.y))).toBeCloseTo(GRAPH.plate.top)
  })

  it('sets each box’s two edges from its own center, so a reader measures from a border', () => {
    const seats = [...analysis.laid(graphs.FETCHED).at.values()]
    expect(seats.map(seat => [seat.left, seat.right])).toStrictEqual(seats.map(seat => [seat.x - seat.w / 2, seat.x + seat.w / 2]))
  })

  it('lays an empty plate for a graph declaring no step, rather than one measured from nothing', () => {
    const empty = analysis.laid([])
    expect(empty.width).toBeGreaterThan(0)
    expect(empty.height).toBeGreaterThan(0)
  })

  it('gives every closed box of the site an even width, so its middle lands on a whole unit', () => {
    const plan = analysis.laid()
    expect(plan.steps.map(step => plan.at.get(step.name)!.w % 2)).toStrictEqual(plan.steps.map(() => 0))
  })
})

describe('the edges a graph declares', () => {
  it('draws one edge per dependency naming a step the graph holds', () => {
    expect(analysis.edges(graphs.CHAIN)).toHaveLength(graphs.CHAIN.flatMap(step => step.reads).length)
  })

  it('draws no edge for a read the graph holds no step for', () => {
    expect(analysis.edges(graphs.DANGLING)).toEqual([{ from: 'here', to: 'also' }])
  })
})

describe('what a held step touches', () => {
  it('holds the steps it descends from and the steps that descend from it', () => {
    expect([...analysis.kin('joined', graphs.CHAIN)].toSorted())
      .toEqual(['fitted', 'joined', 'left', 'right', 'source'])
  })

  it('holds a step that reads nothing and is read by nothing as itself alone', () => {
    expect([...analysis.kin('lone', graphs.lone('lone'))]).toEqual(['lone'])
  })

  it('searches the steps it was given rather than the ones the package declares', () => {
    const fewer = analysis.STEPS.filter(step => step.name !== 'targets')
    expect(analysis.kin('catalog', fewer).has('targets')).toBe(false)
    expect(analysis.kin('catalog').has('targets')).toBe(true)
  })
})

describe('the marks the drawing paints', () => {
  it('paints a step reading nothing as an entry, whatever it returns', () => {
    expect(analysis.markOf(graphs.CHAIN[0]!)).toBe('entry')
    expect(graphs.CHAIN[0]!.kind).toBe('object')
  })

  it('paints every other step as what the package says it returns', () => {
    expect(analysis.markOf(graphs.CHAIN[1]!)).toBe('table')
    expect(analysis.markOf(graphs.CHAIN[4]!)).toBe('object')
  })

  it('names only the marks the graph actually uses', () => {
    expect(analysis.kinds(graphs.CHAIN)).toEqual(['entry', 'object', 'table'])
    expect(analysis.kinds(graphs.lone('one'))).toEqual(['entry'])
  })

  it.for(Object.entries(analysis.SLOT))('paints the mark %s from a slot the drawing vocabulary already declares', ([, slot]) => {
    expect(SLOTS).toContain(slot)
  })

  it('paints every mark the package sends, so none arrives with no slot to take', () => {
    expect([...analysis.kinds(), ...analysis.kinds(graphs.DEEP)].filter(mark => !(mark in analysis.SLOT))).toStrictEqual([])
  })

  it('resolves a mark to the custom property the theme sets per scheme', () => {
    expect(analysis.ink('table')).toBe('var(--tr-stand)')
  })
})

describe('what the drawing says to a reader who cannot see it', () => {
  it('counts the steps, the columns, and the edges rather than stating them', () => {
    expect(analysis.label(analysis.laid(graphs.CHAIN))).toBe(
        'The 5 steps of the analysis graph in 4 columns, with 6 edges between them, '
      + 'each drawn from the step it leaves into the step it reaches'
    )
  })
})

describe('the steps a step touches', () => {
  it('reaches up to every step it descends from and down to every step descending from it', () => {
    expect([...analysis.above('joined', graphs.CHAIN)].toSorted())
      .toStrictEqual(['joined', 'left', 'right', 'source'])
    expect([...analysis.below('left', graphs.CHAIN)].toSorted()).toStrictEqual(['fitted', 'joined', 'left'])
  })

  it('holds both ways at once as the step’s kin', () => {
    expect(analysis.kin('left', graphs.CHAIN))
      .toStrictEqual(analysis.above('left', graphs.CHAIN).union(analysis.below('left', graphs.CHAIN)))
  })
})

describe('the steps a run computes', () => {
  it('runs a step and every step it descends from, each after every step it reads', () => {
    const run = analysis.runOf(analysis.laid(graphs.CHAIN), 'joined')
    expect(run.toSorted()).toStrictEqual(['joined', 'left', 'right', 'source'])
    expect(run.at(0)).toBe('source')
    expect(run.at(-1)).toBe('joined')
  })

  it('runs every step the plate holds where no step is named', () => {
    const plan = analysis.laid(graphs.CHAIN)
    expect(analysis.runOf(plan)).toStrictEqual(plan.columns.flat().map(step => step.name))
  })

  it('leaves out a step computed only where a run names it, and each step reading it, where no step is named', () => {
    const steps = [...graphs.CHAIN.filter(step => step.name !== 'joined'), { kind: 'table', name: 'joined', process: { fetched: [], named: true, operations: [], summary: '' }, reads: ['left', 'right'], says: 'Returns the join' }] satisfies analysis.Step[]
    expect(analysis.runOf(analysis.laid(steps)).toSorted()).toStrictEqual(['left', 'right', 'source'])
    expect(analysis.runOf(analysis.laid(steps), 'fitted')).toContain('joined')
  })
})

describe('the words each mark takes', () => {
  it('takes the role its words read in where it has one, and its own hue where it has none', () => {
    expect(analysis.word('from')).toBe('var(--tm-cashmere-text)')
    expect(analysis.word('into')).toBe('var(--tm-deep)')
    expect(analysis.word('object')).toBe(analysis.ink('object'))
  })

  it('washes what a step came from in a hue no step and no edge of the graph takes', () => {
    const taken = new Set(analysis.kinds().map(mark => analysis.SLOT[mark]))
    expect(taken.has(analysis.SLOT.from)).toBe(false)
    expect(taken.has(analysis.SLOT.into)).toBe(false)
  })
})
