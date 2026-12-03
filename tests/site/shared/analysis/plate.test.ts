import { describe, expect, it } from 'vitest'

import * as plate      from '../../../../docs/.vitepress/lib/shared/analysis/plate.ts'
import { GRAPH }       from '../../../../docs/.vitepress/lib/shared/analysis/schemas.ts'
import * as analysis   from '../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import { SUBCOMMANDS } from '../../../../docs/.vitepress/lib/shared/command/commands.ts'
import * as graphs     from '../../common/analysis/graphs.ts'
import * as markup     from '../../common/harness/markup.ts'
import { THEMED }      from '../../common/drawing/drawn.ts'

const marked = (drawn: string, mark: string): markup.Held[] =>
  markup.marked(markup.elementsIn(drawn), mark)

const outline = (one: markup.Held): number[] =>
  ['x', 'y', 'width', 'height'].map(side => Number(markup.attributeOf(one.node, side)))

const read = (held: readonly markup.Held[], named: string): (string | undefined)[] =>
  held.map(one => markup.attributeOf(one.node, named))

const opened = (steps: analysis.Step[], ...names: string[]): analysis.Laid =>
  analysis.laid(steps, GRAPH, { opened: new Set(names) })

const told = (steps: readonly analysis.Step[], ...names: string[]): analysis.Laid =>
  analysis.laid(steps, GRAPH, { opened: new Set(names), told: true })

describe('the drawing itself', () => {
  it('draws a box and a reachable area for every step the package declares', () => {
    const drawn = plate.analysisGraph()
    expect(marked(drawn, 'tr-dag-box')).toHaveLength(analysis.STEPS.length)
    expect(marked(drawn, 'tr-dag-reach')).toHaveLength(analysis.STEPS.length)
  })

  it('stands each step’s name at the middle of its box, which leaves no room for a control on the page', () => {
    const plan  = analysis.laid()
    const drawn = plate.analysisGraph(plan)
    const boxes = marked(drawn, 'tr-dag-box').map(outline)
    const names = marked(drawn, 'tr-dag-name').slice(analysis.fetches().length)
    expect(read(names, 'x').map(Number)).toStrictEqual(boxes.map(([x, , width]) => x! + width! / 2))
    expect(new Set(plan.steps.map(step => plan.at.get(step.name)!.w)).size).toBe(1)
    expect(marked(drawn, 'tr-dag-toggle')).toStrictEqual([])
  })

  it('lays a bar on the side each edge and feed leaves from and the one it lands on', () => {
    const plan = analysis.laid(graphs.FETCHED)
    expect(marked(plate.analysisGraph(plan), 'tr-dag-sill')).toHaveLength((plan.edges.length + plan.feeds.length) * 2)
  })

  it('draws no edge for a read the graph holds no step for, rather than failing', () => {
    expect(marked(plate.analysisGraph(analysis.laid(graphs.DANGLING)), 'tr-dag-edge')).toHaveLength(1)
  })
})

describe('the fetches ahead of the graph', () => {
  it('draws each fetch as a dashed box feeding the steps it writes for, apart from the steps', () => {
    const plan  = analysis.laid(graphs.FETCHED)
    const drawn = plate.analysisGraph(plan)
    expect(read(marked(drawn, 'tr-dag-step'), 'data-fetch').filter(Boolean)).toStrictEqual(plan.fetches.map(fetch => fetch.name))
    expect(marked(drawn, 'tr-dag-fetch')).toHaveLength(plan.fetches.length)
    expect(marked(drawn, 'tr-dag-feed')).toHaveLength(plan.feeds.length)
  })

  it('names each fetch of the package beside the summary its subcommand carries', () => {
    const labels = read(marked(plate.analysisGraph(), 'tr-dag-step'), 'aria-label')
    const swot   = SUBCOMMANDS.find(one => one.name === 'tidemark fetch swot')!.summary
    expect(labels.find(label => label?.startsWith('tidemark fetch swot'))).toContain(swot.slice(1))
  })

  it('reaches no fetch by the keyboard, since a fetch is no step to hold', () => {
    const drawn = plate.analysisGraph(analysis.laid(graphs.FETCHED))
    expect(read(marked(drawn, 'tr-dag-step').filter(one => markup.attributeOf(one.node, 'data-fetch')), 'tabindex')
      .filter(Boolean)).toStrictEqual([])
  })
})

describe('a step opened into its process', () => {
  it('draws no control on a step on the page, even one left open', () => {
    expect(marked(plate.analysisGraph(opened(graphs.FETCHED, 'heights')), 'tr-dag-toggle')).toStrictEqual([])
  })

  it('draws a control in the expanded view on each step whose process holds an operation, saying whether the step is open', () => {
    const drawn    = plate.analysisGraph(told(graphs.FETCHED, 'heights'))
    const controls = marked(drawn, 'tr-dag-toggle')
    expect(read(controls, 'data-toggle')).toStrictEqual(['heights'])
    expect(read(controls, 'aria-expanded')).toStrictEqual(['true'])
    expect(read(controls, 'tabindex')).toStrictEqual(['0'])
  })

  it('sets each control right after its step, so Tab reaches a step and then its control', () => {
    const drawn = plate.analysisGraph(told(graphs.FETCHED))
    const order = markup.elementsIn(drawn)
      .filter(one => markup.attributeOf(one.node, 'tabindex') === '0')
      .map(one => read([one], 'data-step').concat(read([one], 'data-toggle')))
    expect(order).toStrictEqual([['parts', undefined], ['samples', undefined], ['heights', undefined], [undefined, 'heights']])
  })

  it('draws no control on a step declaring no process, even in the expanded view', () => {
    expect(marked(plate.analysisGraph(told(graphs.CHAIN)), 'tr-dag-toggle')).toStrictEqual([])
  })

  it('draws a card for each operation, a dashed rule round each split, and the settings and functions it names', () => {
    const drawn = plate.analysisGraph(opened(graphs.FETCHED, 'heights'))
    const words = (mark: string): string[] => marked(drawn, mark).map(one => markup.textOf(one.node))
    expect(marked(drawn, 'tr-dag-card')).toHaveLength(4)
    expect(marked(drawn, 'tr-dag-split')).toHaveLength(1)
    expect(words('tr-dag-setting')).toStrictEqual(['radius_m = 5000', 'reduction = median, clipped'])
    expect(words('tr-dag-runs')).toStrictEqual(['Samples.nearby', 'Gathered.reduced'])
    expect(words('tr-dag-label')).toStrictEqual(['by level', 'Level 2', 'Level 3'])
  })

  it('opens every step of the package without a length it could not measure', () => {
    const every = analysis.STEPS.map(step => step.name)
    expect(plate.analysisGraph(opened([...analysis.STEPS], ...every))).not.toContain('NaN')
  })
})

describe('a step telling its summary in the expanded view', () => {
  it('leaves room for the control in the expanded view beside the widest name, at least the summary’s width', () => {
    const wide  = 'a'.repeat(40)
    const steps = [...graphs.FETCHED, { ...graphs.FETCHED.at(-1)!, name: wide }]
    const [page, expanded] = [analysis.laid(steps).at.get(wide)!, told(steps).at.get(wide)!]
    expect(expanded.w - page.w).toBe(GRAPH.box.toggle)
    expect(told(graphs.FETCHED).at.get('heights')!.w).toBe(GRAPH.told.width)
  })

  it('leaves no room for a control on a step whose process holds no operation', () => {
    const wide  = 'a'.repeat(40)
    const steps = [...graphs.FETCHED, { ...graphs.FETCHED[0]!, name: wide }]
    expect(told(steps).at.get(wide)!.w).toBe(analysis.laid(steps).at.get(wide)!.w)
  })

  it('sets each closed step’s name from its box’s left over its summary, and an open step’s summary once', () => {
    const plan   = analysis.laid(graphs.FETCHED, GRAPH, { opened: new Set(['heights']), told: true })
    const held   = markup.elementsIn(plate.analysisGraph(plan))
    const within = (name: string, mark: string): markup.Held[] => markup.marked(held, mark)
      .filter(one => one.above.some(above => markup.attributeOf(above, 'data-step') === name))
    const says   = (name: string): string => within(name, 'tr-dag-says').map(one => markup.textOf(one.node)).join(' ')
    const name   = within('parts', 'tr-dag-name')[0]!.node
    expect(says('parts')).toBe(graphs.FETCHED.find(one => one.name === 'parts')!.process!.summary)
    expect(says('heights')).toBe(graphs.FETCHED.find(one => one.name === 'heights')!.process!.summary)
    expect(Number(markup.attributeOf(name, 'x'))).toBe(plan.at.get('parts')!.left + GRAPH.sheet.pad)
    expect(markup.attributeOf(name, 'style')).toBe('text-anchor: start')
  })

  it('tells every step of the package without a length it could not measure', () => {
    expect(plate.analysisGraph(analysis.laid(analysis.STEPS, GRAPH, { told: true }))).not.toContain('NaN')
  })
})

describe('the color an edge is drawn in', () => {
  it('holds the leaving color until the edge is nearly in, so the turn falls at the arrival', () => {
    const stops = markup.elementsIn(plate.analysisGraph(analysis.laid(graphs.CHAIN)))
      .filter(one => one.node.tag === 'stop')
      .slice(0, 4)
    const color = read(stops, 'stop-color')
    expect(read(stops, 'offset').map(Number)).toEqual([0, ...GRAPH.route.blend, 1])
    expect(color[0]).toBe(color[1])
    expect(color[2]).toBe(color[3])
  })

  it('blends only the edges between two steps, leaving each feed in its own dashes', () => {
    const plan = analysis.laid(graphs.FETCHED)
    expect(markup.elementsIn(plate.analysisGraph(plan)).filter(one => one.node.tag === 'linearGradient'))
      .toHaveLength(plan.edges.length)
  })

  it('never lets an edge render as a filled shape, which a stroke-only path must not', () => {
    expect(read(marked(plate.analysisGraph(), 'tr-dag-edge'), 'fill').filter(Boolean)).toEqual([])
  })

  it('carries the two groups the lighting writes into', () => {
    const drawn = plate.analysisGraph()
    expect(read(markup.elementsIn(drawn), 'data-tide').filter(Boolean)).toStrictEqual([plate.WASH, plate.OVER])
  })

  it('stands on the same plate every other drawing stands on', () => {
    const [root] = markup.elementsIn(plate.analysisGraph())
    expect(markup.classesOf(root!.node)).toEqual(['tr', 'tr-dag'])
  })

  it('draws a graph declaring no step without a length it could not measure', () => {
    expect(plate.analysisGraph(analysis.laid([]))).not.toContain('NaN')
  })
})

describe('what each step carries', () => {
  it('names each step by its name alone, leaving its sentence to the card it opens', () => {
    const drawn = plate.analysisGraph(analysis.laid(graphs.CHAIN))
    expect(read(marked(drawn, 'tr-dag-step'), 'aria-label').toSorted())
      .toStrictEqual(graphs.CHAIN.map(step => step.name).toSorted())
    expect(drawn).not.toContain('<title>')
  })

  it('sets each step’s own hue on it and lays a ring round its box for a run to draw', () => {
    const drawn = plate.analysisGraph(analysis.laid(graphs.CHAIN))
    expect(read(marked(drawn, 'tr-dag-step'), 'style')).toContain(`--tm-hue: ${analysis.ink('entry')}`)
    expect(marked(drawn, 'tr-dag-ring')).toHaveLength(graphs.CHAIN.length)
  })

  it('lays each step’s ring its own width clear of the box, its corners rounded that much wider', () => {
    const drawn            = plate.analysisGraph(opened(graphs.FETCHED, 'heights'))
    const rings            = marked(drawn, 'tr-dag-ring')
    const { radius, ring } = GRAPH.box
    const cleared          = ([x, y, width, height]: number[]): number[] =>
      [x! - ring, y! - ring, width! + ring * 2, height! + ring * 2]
    expect(rings.map(outline)).toStrictEqual(marked(drawn, 'tr-dag-box').map(outline).map(cleared))
    expect(read(rings, 'rx')).toStrictEqual(rings.map(() => `${radius + ring}`))
  })

  it('leaves every step reachable by keyboard, so a reader can hold one without a pointer', () => {
    expect(read(marked(plate.analysisGraph(), 'tr-dag-step').filter(one => markup.attributeOf(one.node, 'data-step')), 'tabindex'))
      .toEqual(analysis.STEPS.map(() => '0'))
  })
})

describe('the order a keyboard reaches the steps in', () => {
  it('reaches them a column at a time, from the top down within each', () => {
    const plan = analysis.laid()
    expect(read(marked(plate.analysisGraph(plan), 'tr-dag-step'), 'data-step').filter(Boolean))
      .toStrictEqual(plan.columns.flat().map(step => step.name))
  })
})

describe('the tide a held step raises', () => {
  it('washes what it came from apart from what it ends up in, naming each side for the sheet', () => {
    const { plan } = graphs.seats()
    expect(read(markup.elementsIn(plate.tide('joined', plan).under), 'data-side').toSorted())
      .toStrictEqual(['from', 'from', 'from', 'into'])
  })

  it('fills each side in the hue its ring takes in the key, the warm one mixed again in the dark', () => {
    const fills = THEMED.rules.filter(rule => rule.names('tr-dag-tint')).filter(rule => rule.attributes.length > 0)
      .map(rule => JSON.stringify([rule.classes.includes('dark'), rule.attributes.map(one => one.value).join(), `var(${rule.reads[0]})`]))
    expect(new Set(fills)).toStrictEqual(new Set([
      [false, 'from', analysis.ink('from')],
      [true,  'from', analysis.ink('from')],
      [false, 'into', analysis.ink('into')]
    ].map(fill => JSON.stringify(fill))))
  })

  it('washes one step at a time, so a step beside an ancestor is never tinted with it', () => {
    const { plan } = graphs.seats()
    const washed   = read(markup.elementsIn(plate.tide('left', plan).under), 'y').map(Number)
    const beside   = plan.at.get('right')!
    expect(analysis.kin('left', graphs.CHAIN).has('right')).toBe(false)
    expect(washed).not.toContainEqual(beside.y - GRAPH.lit.halo)
    expect(washed.length).toBeGreaterThan(0)
  })

  it('runs the waterline level through the held step’s head, in the margins beside its column', () => {
    const { plan } = graphs.seats()
    const held     = plan.at.get('joined')!
    const path     = markup.attributeOf(marked(plate.tide('joined', plan).over, 'tr-dag-waterline')[0]!.node, 'd')!
    const ends     = [...path.matchAll(/M(-?[\d.]+) (-?[\d.]+) H(-?[\d.]+)/gu)].map(match => match.slice(1).map(Number))
    expect(ends.map(([, y]) => y)).toStrictEqual([held.y + GRAPH.box.height / 2, held.y + GRAPH.box.height / 2])
    expect(Math.max(...ends.map(([from, , to]) => Math.min(to! - held.left, held.right - from!)))).toBeLessThanOrEqual(0)
  })

  it('draws no stub of waterline past the last column, where no margin is left to mark', () => {
    const plan = analysis.laid(graphs.FANNED)
    const path = markup.attributeOf(marked(plate.tide('one', plan).over, 'tr-dag-waterline')[0]!.node, 'd')!
    expect(path.match(/M/gu)).toHaveLength(1)
  })

  it.each(graphs.GRAPHS)('keeps every wash inside the plate, on %s', (_, steps) => {
    const { plan } = graphs.seats(steps)
    expect(steps.flatMap(step => read(markup.elementsIn(plate.tide(step.name, plan).under), 'y'))
      .filter(y => Number(y) < 0)).toStrictEqual([])
  })
})
