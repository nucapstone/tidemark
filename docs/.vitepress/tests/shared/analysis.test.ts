import { describe, expect, it } from 'vitest'

import * as analysis                            from '../../lib/shared/analysis.ts'
import { SLOTS }                                from '../../lib/shared/paint.ts'
import { CHAIN, DANGLING, DEEP, GRAPHS, seats } from '../common/graphs.ts'

describe('what the package writes for the drawing', () => {
  it('carries every field the drawing reads, so a rename fails here', () => {
    for (const step of analysis.STEPS) {
      expect(Object.keys(step).toSorted()).toEqual(['kind', 'name', 'reads', 'says'])
    }
  })
})

describe('the layers a graph falls into', () => {
  it('puts a step one layer below the deepest step it reads', () => {
    const depth = new Map(analysis.layered(CHAIN)
      .flatMap((band, index) => band.map(step => [step.name, index] as const)))
    expect(depth.get('source')).toBe(0)
    expect(depth.get('left')).toBe(1)
    expect(depth.get('joined')).toBe(2)
    expect(depth.get('fitted')).toBe(3)
  })

  it.each(GRAPHS)('holds every step of %s in exactly one layer', (_, steps) => {
    expect(analysis.layered(steps).flat().map(step => step.name).toSorted())
      .toEqual(steps.map(step => step.name).toSorted())
  })

  it('reads the layers out of the package rather than a list beside it', () => {
    expect(analysis.layered().flat()).toHaveLength(analysis.STEPS.length)
  })

  it('seats a step below a name the graph holds no step for rather than dropping it', () => {
    expect(analysis.layered(DANGLING).flat().map(step => step.name)).toContain('after')
  })
})

describe('the plate the steps are laid on', () => {
  it('makes a lane wide enough for the longest identifier the graph declares', () => {
    const short = analysis.laid([{ kind: 'object', name: 'a', reads: [], says: '' }])
    const long  = analysis.laid([{ kind: 'object', name: 'a_very_long_step_name', reads: [], says: '' }])
    expect(long.width).toBeGreaterThan(short.width)
  })

  it('grows taller with each further layer rather than by a height written down', () => {
    const flat = analysis.laid([{ kind: 'object', name: 'one', reads: [], says: '' }])
    expect(analysis.laid(CHAIN).height).toBeGreaterThan(flat.height)
  })

  it.each(GRAPHS)('keeps every box of %s inside the plate it sized', (_, steps) => {
    const { plan } = seats(steps)
    for (const seat of plan.at.values()) {
      expect(seat.left).toBeGreaterThanOrEqual(0)
      expect(seat.right).toBeLessThanOrEqual(plan.width)
      expect(seat.y + seat.h).toBeLessThanOrEqual(plan.height)
    }
  })

  it('sets each box’s two edges from its own center, so a reader measures from a border', () => {
    const { plan } = seats()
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

  it('centers each layer, so a row of one sits over the middle of a row of three', () => {
    const { plan } = seats()
    expect(plan.at.get('source')!.x).toBeCloseTo(plan.width / 2, 0)
  })
})

describe('the runs a graph declares', () => {
  it('draws one run per dependency naming a step the graph holds', () => {
    expect(analysis.edges(CHAIN)).toHaveLength(CHAIN.flatMap(step => step.reads).length)
  })

  it('draws no run for a read the graph holds no step for', () => {
    expect(analysis.edges(DANGLING)).toEqual([{ from: 'here', to: 'also' }])
  })
})

describe('what a held step touches', () => {
  it('holds the steps it descends from and the steps that descend from it', () => {
    expect([...analysis.kin('joined', CHAIN)].toSorted())
      .toEqual(['fitted', 'joined', 'left', 'right', 'source'])
  })

  it('leaves out a step on neither side of it', () => {
    expect(analysis.kin('left', CHAIN).has('right')).toBe(false)
  })

  it('holds a step that reads nothing and is read by nothing as itself alone', () => {
    expect([...analysis.kin('lone', [{ kind: 'object', name: 'lone', reads: [], says: '' }])])
      .toEqual(['lone'])
  })

  it('searches the steps it was given rather than the ones the package declares', () => {
    const fewer = analysis.STEPS.filter(step => step.name !== 'targets')
    expect(analysis.kin('catalog', fewer).has('targets')).toBe(false)
    expect(analysis.kin('catalog').has('targets')).toBe(true)
  })
})

describe('the marks the drawing paints', () => {
  it('paints a step reading nothing as an entry, whatever it returns', () => {
    expect(analysis.markOf(CHAIN[0]!)).toBe('entry')
    expect(CHAIN[0]!.kind).toBe('object')
  })

  it('paints every other step as what the package says it returns', () => {
    expect(analysis.markOf(CHAIN[1]!)).toBe('table')
    expect(analysis.markOf(CHAIN[4]!)).toBe('object')
  })

  it('names only the marks the graph actually uses', () => {
    expect(analysis.kinds(CHAIN)).toEqual(['entry', 'object', 'table'])
    expect(analysis.kinds([{ kind: 'object', name: 'one', reads: [], says: '' }])).toEqual(['entry'])
  })

  it('paints every mark from a slot the drawing vocabulary already declares', () => {
    for (const slot of Object.values(analysis.SLOT)) expect(SLOTS).toContain(slot)
  })

  it('paints every mark the package sends, so none arrives with no slot to take', () => {
    for (const mark of [...analysis.kinds(), ...analysis.kinds(DEEP)]) {
      expect(Object.keys(analysis.SLOT)).toContain(mark)
    }
  })

  it('resolves a mark to the custom property the theme sets per scheme', () => {
    expect(analysis.ink('table')).toBe('var(--tr-stand)')
  })
})

describe('what the drawing says to a reader who cannot see it', () => {
  it('counts the steps, the layers, and the runs rather than stating them', () => {
    expect(analysis.label(analysis.laid(CHAIN))).toBe(
      'The 5 steps of the analysis graph in 4 layers, with 6 runs between them, '
      + 'each drawn from the step it leaves into the step it reaches'
    )
  })
})
