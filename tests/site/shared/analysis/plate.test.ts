import { describe, expect, it } from 'vitest'

import * as plate    from '../../../../docs/.vitepress/lib/shared/analysis/plate.ts'
import { GRAPH }     from '../../../../docs/.vitepress/lib/shared/analysis/schemas.ts'
import * as analysis from '../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import * as graphs   from '../../common/analysis/graphs.ts'
import * as markup   from '../../common/harness/markup.ts'
import { THEMED }    from '../../common/drawing/drawn.ts'

const marked = (drawn: string, mark: string): markup.Held[] =>
  markup.marked(markup.elementsIn(drawn), mark)

const outline = (one: markup.Held): number[] =>
  ['x', 'y', 'width', 'height'].map(side => Number(markup.attributeOf(one.node, side)))

const read = (held: readonly markup.Held[], named: string): (string | undefined)[] =>
  held.map(one => markup.attributeOf(one.node, named))

describe('the drawing itself', () => {
  it('draws a box and a reachable area for every step the package declares', () => {
    const drawn = plate.analysisGraph()
    expect(marked(drawn, 'tr-dag-box')).toHaveLength(analysis.STEPS.length)
    expect(marked(drawn, 'tr-dag-reach')).toHaveLength(analysis.STEPS.length)
  })

  it('stands each step’s name at the middle of its box', () => {
    const drawn = plate.analysisGraph()
    const boxes = marked(drawn, 'tr-dag-box').map(outline)
    expect(read(marked(drawn, 'tr-dag-name'), 'x').map(Number))
      .toStrictEqual(boxes.map(([x, , width]) => x! + width! / 2))
  })

  it('lays a bar on the border each edge leaves from and the one it lands on', () => {
    expect(marked(plate.analysisGraph(analysis.laid(graphs.CHAIN)), 'tr-dag-sill'))
      .toHaveLength(analysis.edges(graphs.CHAIN).length * 2)
  })

  it('draws no edge for a read the graph holds no step for, rather than failing', () => {
    expect(marked(plate.analysisGraph(analysis.laid(graphs.DANGLING)), 'tr-dag-edge')).toHaveLength(1)
  })
})

describe('the color an edge is drawn in', () => {
  it('holds the leaving color until the edge is nearly down, so the turn falls at the arrival', () => {
    const stops = markup.elementsIn(plate.analysisGraph(analysis.laid(graphs.CHAIN)))
      .filter(one => one.node.tag === 'stop')
      .slice(0, 4)
    const color = read(stops, 'stop-color')
    expect(read(stops, 'offset').map(Number)).toEqual([0, ...GRAPH.route.blend, 1])
    expect(color[0]).toBe(color[1])
    expect(color[2]).toBe(color[3])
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

  it('carries no width of its own, so it scales to the column it sits in', () => {
    expect(plate.analysisGraph(analysis.laid(graphs.CHAIN))).not.toContain('max-width')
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
    const drawn            = plate.analysisGraph(analysis.laid(graphs.CHAIN))
    const rings            = marked(drawn, 'tr-dag-ring')
    const { radius, ring } = GRAPH.box
    const cleared          = ([x, y, width, height]: number[]): number[] =>
      [x! - ring, y! - ring, width! + ring * 2, height! + ring * 2]
    expect(rings.map(outline)).toStrictEqual(marked(drawn, 'tr-dag-box').map(outline).map(cleared))
    expect(read(rings, 'rx')).toStrictEqual(rings.map(() => `${radius + ring}`))
  })

  it('leaves every step reachable by keyboard, so a reader can hold one without a pointer', () => {
    expect(read(marked(plate.analysisGraph(), 'tr-dag-step'), 'tabindex'))
      .toEqual(analysis.STEPS.map(() => '0'))
  })
})

describe('the order a keyboard reaches the steps in', () => {
  it('reaches them a layer at a time, left to right within each', () => {
    const plan = analysis.laid()
    expect(read(marked(plate.analysisGraph(plan), 'tr-dag-step'), 'data-step'))
      .toStrictEqual(plan.bands.flat().map(step => step.name))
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
    const washed   = read(markup.elementsIn(plate.tide('left', plan).under), 'x').map(Number)
    const beside   = plan.at.get('right')!
    expect(analysis.kin('left', graphs.CHAIN).has('right')).toBe(false)
    expect(washed).not.toContainEqual(beside.left - GRAPH.lit.halo)
    expect(washed.length).toBeGreaterThan(0)
  })

  it('runs the waterline in the margins rather than across the row it marks', () => {
    const { plan } = graphs.seats()
    const { over } = plate.tide('joined', plan)
    expect(marked(over, 'tr-dag-waterline')).toHaveLength(1)
    expect(over).not.toContain(`H${plan.at.get('joined')!.x}`)
  })

  it('draws no stub of waterline beside a row that fills the plate, where no margin is left to mark', () => {
    const plan = analysis.laid(graphs.FANNED)
    const wide = plan.bands.find(band => band.length > 1)!
    expect(plate.tide(wide[0]!.name, plan).over).toContain('d=""')
  })

  it.each(graphs.GRAPHS)('keeps every wash inside the plate, on %s', (_, steps) => {
    const { plan } = graphs.seats(steps)
    expect(steps.flatMap(step => read(markup.elementsIn(plate.tide(step.name, plan).under), 'x'))
      .filter(x => Number(x) < 0)).toStrictEqual([])
  })
})
