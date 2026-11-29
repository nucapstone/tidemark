import { describe, expect, it } from 'vitest'

import { GRAPH }     from '../../../lib/shared/analysis/schemas.ts'
import * as analysis from '../../../lib/shared/analysis/graph.ts'
import * as graphs   from '../../common/analysis/graphs.ts'

describe('a step moved by hand', () => {
  it('holds a moved step at the top it was moved to, the rest of its column moving clear', () => {
    const plan = analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([['two', 500]]) })
    expect(plan.at.get('two')!.y - plan.lift).toBe(500)
    expect(graphs.crowded(plan)).toStrictEqual([])
  })

  it('lifts the boxes above two pins set close together clear of them, crowding none', () => {
    const plan = analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([['two', 200], ['three', 205]]) })
    expect(graphs.crowded(plan)).toStrictEqual([])
  })

  it('moves only the column a moved step stands in, every other box holding its place', () => {
    const free  = analysis.laid()
    const depth = free.at.get('ratings')!.depth
    const moved = analysis.laid(analysis.STEPS, GRAPH, { pins: new Map([['ratings', free.at.get('ratings')!.y - free.lift + 24]]) })
    const away  = (plan: analysis.Laid): number[][] =>
      [...plan.at].filter(([, seat]) => seat.depth !== depth).map(([, seat]) => [seat.left, seat.y - plan.lift])
    expect(away(moved)).toStrictEqual(away(free))
  })

  it('reorders a column once a step is moved past the one below it', () => {
    const plan  = analysis.laid(graphs.FANNED, GRAPH, { pins: new Map([['four', -500]]) })
    const names = plan.columns[1]!.map(step => step.name)
    expect(names[0]).toBe('four')
  })
})
