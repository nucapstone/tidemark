import { describe, expect, it } from 'vitest'

import { GRAPH }     from '../../../../docs/.vitepress/lib/shared/analysis/schemas.ts'
import * as analysis from '../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import * as graphs   from '../../common/analysis/graphs.ts'
import { placed }     from '../../../../docs/.vitepress/lib/shared/analysis/place.ts'

/**
 * The left and top of every box standing outside the column of depth `depth`.
 */
const away = (plan: analysis.Laid, depth: number): number[][] =>
  [...plan.at].filter(([, seat]) => seat.depth !== depth).map(([, seat]) => [seat.left, seat.y])

/**
 * How tall a lane and a step stand in the column the tie test lays out.
 */
const TALL = new Map([['lane', 4], ['step', 28]])

describe('a step moved to the top a lane holds', () => {
  it('keeps the step above the shorter lane standing at that top', () => {
    const tops = placed([['lane', 'step']], [], name => TALL.get(name)!, new Map([['step', -14]]), () => 10)
    expect(tops.top.get('step')).toBe(0)
    expect(tops.top.get('lane')).toBe(38)
  })
})

describe('a step moved by hand', () => {
  it('holds a moved step as far below its free top as it was moved, the rest of its column moving clear', () => {
    const free = analysis.laid(graphs.FANNED)
    const plan = analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([['two', 24]]) })
    expect(plan.at.get('two')!.y - free.at.get('two')!.y).toBe(24)
    expect(plan.moved.get('two')).toBe(24)
    expect(graphs.crowded(plan)).toStrictEqual([])
  })

  it('stops a step moved past the foot of its column one gap below the lowest other box', () => {
    const free   = analysis.laid(graphs.FANNED)
    const others = ['one', 'three', 'four'].map(name => free.at.get(name)!)
    const two    = analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([['two', 500]]) }).at.get('two')!
    expect(two.y).toBeCloseTo(Math.max(...others.map(seat => seat.y + seat.h)) + GRAPH.box.gap)
    expect(analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([['two', 1000]]) }).at.get('two')!.y).toBe(two.y)
  })

  it('stops a step moved past the head of its column one gap above the highest other box, or at the top of the plate', () => {
    const free   = analysis.laid(graphs.FANNED)
    const others = ['one', 'three', 'four'].map(name => free.at.get(name)!)
    const two    = analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([['two', -500]]) }).at.get('two')!
    expect(two.y).toBeCloseTo(Math.max(GRAPH.plate.top, Math.min(...others.map(seat => seat.y)) - GRAPH.box.gap - two.h))
    expect(analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([['two', -1000]]) }).at.get('two')!.y).toBe(two.y)
  })

  it('lifts the boxes above two pins set close together clear of them, crowding none', () => {
    const plan = analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([['two', 200], ['three', 205]]) })
    expect(graphs.crowded(plan)).toStrictEqual([])
  })

  it('moves only the column a moved step stands in, every other box holding its place', () => {
    const free  = analysis.laid()
    const depth = free.at.get('ratings')!.depth
    const moved = analysis.laid(analysis.STEPS, GRAPH, { pins: new Map([['ratings', 24]]) })
    expect(away(moved, depth)).toStrictEqual(away(free, depth))
  })

  it('reorders a column once a step is moved past the one below it', () => {
    const plan  = analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([['four', -500]]) })
    const names = plan.columns[1]!.map(step => step.name)
    expect(names[0]).toBe('four')
  })

})

describe('the rest of the drawing around a moved step', () => {
  it.each([['up', -500], ['down', 500]] as const)('moves the topmost step %s without shifting any other column', (_, by) => {
    const free    = analysis.laid(graphs.FANNED)
    const topmost = free.columns[1]![0]!.name
    const plan    = analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([[topmost, by]]) })
    expect(away(plan, 1)).toStrictEqual(away(free, 1))
  })

  it('stops a step moved up at the top of the plate', () => {
    const topmost = analysis.laid(graphs.FANNED).columns[1]![0]!.name
    const plan    = analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([[topmost, -500]]) })
    expect(plan.at.get(topmost)!.y).toBe(GRAPH.plate.top)
    expect(graphs.crowded(plan)).toStrictEqual([])
  })

  it('keeps a moved step the same way above its free top once another step opens', () => {
    const opened = { opened: new Set(['heights']) }
    const free   = analysis.laid(analysis.STEPS, GRAPH, opened)
    const plan   = analysis.laid(analysis.STEPS, GRAPH, { ...opened, pins: new Map([['ratings', -24]]) })
    expect(plan.at.get('ratings')!.y - free.at.get('ratings')!.y).toBe(-24)
  })
})
