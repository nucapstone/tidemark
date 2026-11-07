import { describe, expect, it } from 'vitest'

import { GRAPH }     from '../../../lib/shared/analysis/schemas.ts'
import * as analysis from '../../../lib/shared/analysis/graph.ts'
import { SLOTS }     from '../../../lib/shared/drawing/paint.ts'
import * as graphs   from '../../common/analysis/graphs.ts'

const kinded = (kind: string): analysis.Step[] => analysis.STEPS.filter(step => step.kind === kind)

const depths = (plan: analysis.Laid): Map<string, number> =>
  new Map([...plan.at].map(([name, seat]) => [name, seat.depth]))

describe('what the package writes for the drawing', () => {
  it('carries every field the drawing reads, so a rename fails here', () => {
    for (const step of analysis.STEPS) {
      expect(Object.keys(step).toSorted()).toEqual(['kind', 'name', 'promises', 'reads', 'says'])
    }
  })

  it('carries the promises of each table’s check, and none for a step returning an object', () => {
    expect(kinded('table').every(step => step.promises?.sentences.length)).toBe(true)
    expect(kinded('object').every(step => step.promises === null)).toBe(true)
  })
})

describe('the layers a graph falls into', () => {
  it('puts a step one layer below the deepest step it reads', () => {
    expect(Object.fromEntries(depths(analysis.laid(graphs.CHAIN))))
      .toEqual({ fitted: 3, joined: 2, left: 1, right: 1, source: 0 })
  })

  it.each(graphs.GRAPHS)('sets every step of %s below every step it reads', (_, steps) => {
    const depth = depths(analysis.laid(steps))
    for (const edge of analysis.edges(steps)) {
      expect(depth.get(edge.to)).toBeGreaterThan(depth.get(edge.from)!)
    }
  })

  it.each(graphs.GRAPHS)('holds every step of %s in exactly one layer', (_, steps) => {
    expect(analysis.laid(steps)
      .bands.flat()
      .map(step => step.name)
      .toSorted())
      .toEqual(steps.map(step => step.name).toSorted())
  })

  it('reads the layers out of the package rather than a list beside it', () => {
    expect(analysis.laid().bands.flat()).toHaveLength(analysis.STEPS.length)
  })

  it('seats a step whose read names no step the graph holds rather than dropping it', () => {
    expect(analysis.laid(graphs.DANGLING).at.has('after')).toBe(true)
  })

  it('keeps steps reading and read by the same steps in the order the package declares them', () => {
    const read    = new Set(analysis.STEPS.flatMap(step => step.reads))
    const [, row] = analysis.laid().bands
    expect(row!.filter(step => !read.has(step.name)).map(step => step.name)).toEqual(['anchors', 'targets'])
    expect(analysis.laid(graphs.CHAIN).bands[1]!.map(step => step.name)).toEqual(['left', 'right'])
  })

  it.each(graphs.GRAPHS)('lays %s out the same way every time', (_, steps) => {
    expect(analysis.laid(steps)).toStrictEqual(analysis.laid([...steps]))
  })
})

describe('the plate the steps are laid on', () => {
  it('makes a lane wide enough for the longest identifier the graph declares', () => {
    const long = analysis.laid(graphs.lone('a_very_long_step_name'))
    expect(long.width).toBeGreaterThan(analysis.laid(graphs.lone('a')).width)
  })

  it('grows taller with each further layer rather than by a height written down', () => {
    expect(analysis.laid(graphs.CHAIN).height).toBeGreaterThan(analysis.laid(graphs.lone('one')).height)
  })

  it('lays the plate from the record it is given', () => {
    const spaced = { ...GRAPH, rows: { ...GRAPH.rows, gap: GRAPH.rows.gap * 2 } }
    expect(analysis.laid(graphs.CHAIN, spaced).height)
      .toBeGreaterThan(analysis.laid(graphs.CHAIN).height)
  })

  it.each(graphs.GRAPHS)('keeps every box of %s inside the plate it sized', (_, steps) => {
    const { plan } = graphs.seats(steps)
    for (const seat of plan.at.values()) {
      expect(seat.left).toBeGreaterThanOrEqual(0)
      expect(seat.right).toBeLessThanOrEqual(plan.width)
      expect(seat.y + seat.h).toBeLessThanOrEqual(plan.height)
    }
  })

  it('sets each box’s two edges from its own center, so a reader measures from a border', () => {
    const { plan } = graphs.seats()
    for (const seat of plan.at.values()) {
      expect(seat.left).toBe(seat.x - seat.w / 2)
      expect(seat.right).toBe(seat.x + seat.w / 2)
    }
  })

  it('lays an empty plate for a graph declaring no step, rather than one measured from nothing', () => {
    const empty = analysis.laid([])
    expect(empty.width).toBeGreaterThan(0)
    expect(empty.height).toBeGreaterThan(0)
  })

  it('sets a step over the middle of the row it alone feeds', () => {
    const plan    = analysis.laid(graphs.FANNED)
    const [, row] = plan.bands
    const centers = row!.map(step => plan.at.get(step.name)!.x)
    expect(plan.at.get('root')!.x).toBe((Math.min(...centers) + Math.max(...centers)) / 2)
  })
})

describe('where each box stands on the plate', () => {
  it('leaves as much room on either side of the site’s boxes, since every box centers on a whole unit', () => {
    const plan  = analysis.laid()
    const seats = [...plan.at.values()]
    expect(seats.map(seat => [seat.x % 1, seat.w % 2])).toStrictEqual(seats.map(() => [0, 0]))
    expect(Math.min(...seats.map(seat => seat.left)))
      .toBe(plan.width - Math.max(...seats.map(seat => seat.right)))
  })
})

describe('the edges a graph declares', () => {
  it('draws one edge per dependency naming a step the graph holds', () => {
    expect(analysis.edges(graphs.CHAIN)).toHaveLength(graphs.CHAIN.flatMap(step => step.reads).length)
  })

  it('draws no edge for a read the graph holds no step for', () => {
    expect(analysis.edges(graphs.DANGLING)).toEqual([{ from: 'here', to: 'also' }])
  })

  it.each(graphs.GRAPHS)('stands a column under each edge of %s spanning more than one layer', (_, steps) => {
    const plan = analysis.laid(steps)
    const deep = plan.edges.filter(edge =>
      plan.at.get(edge.to)!.depth > plan.at.get(edge.from)!.depth + 1)
    expect([...plan.columns.keys()]).toEqual(deep)
  })
})

describe('what a held step touches', () => {
  it('holds the steps it descends from and the steps that descend from it', () => {
    expect([...analysis.kin('joined', graphs.CHAIN)].toSorted())
      .toEqual(['fitted', 'joined', 'left', 'right', 'source'])
  })

  it('leaves out a step on neither side of it', () => {
    expect(analysis.kin('left', graphs.CHAIN).has('right')).toBe(false)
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

  it('paints every mark from a slot the drawing vocabulary already declares', () => {
    for (const slot of Object.values(analysis.SLOT)) expect(SLOTS).toContain(slot)
  })

  it('paints every mark the package sends, so none arrives with no slot to take', () => {
    for (const mark of [...analysis.kinds(), ...analysis.kinds(graphs.DEEP)]) {
      expect(Object.keys(analysis.SLOT)).toContain(mark)
    }
  })

  it('resolves a mark to the custom property the theme sets per scheme', () => {
    expect(analysis.ink('table')).toBe('var(--tr-stand)')
  })
})

describe('what the drawing says to a reader who cannot see it', () => {
  it('counts the steps, the layers, and the edges rather than stating them', () => {
    expect(analysis.label(analysis.laid(graphs.CHAIN))).toBe(
        'The 5 steps of the analysis graph in 4 layers, with 6 edges between them, '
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
    const plan = analysis.laid(graphs.CHAIN)
    expect(analysis.runOf(plan, 'joined')).toStrictEqual(['source', 'left', 'right', 'joined'])
  })

  it('runs every step the plate holds where no step is named', () => {
    const plan = analysis.laid(graphs.CHAIN)
    expect(analysis.runOf(plan)).toStrictEqual(plan.bands.flat().map(step => step.name))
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

describe('the package’s graph', () => {
  it('stands at least half as tall as it is wide, so its layers spread apart', () => {
    const plan = analysis.laid()
    expect(plan.height / plan.width).toBeGreaterThanOrEqual(0.5)
  })
})
