import { describe, expect, it } from 'vitest'

import * as geometry from '../../../../../docs/classroom/presentations/transition/geometry.ts'

describe('where a slide’s parts stand', () => {
  it('composes two matrices field by field as the first followed by the second', () => {
    const target = { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 } as DOMMatrix
    geometry.composed(target, { a: 2, b: 0, c: 0, d: 3, e: 5, f: 7 } as DOMMatrix, {
      a : 1,
      b : 1,
      c : -1,
      d : 1,
      e : 10,
      f : 20
    } as DOMMatrix)
    expect(target).toStrictEqual({ a: 2, b: 3, c: -2, d: 3, e: 25, f: 67 })
  })

  it('reads every corner of a plain outline, absolute or relative', () => {
    expect(geometry.cornersIn('M0 0H10V5h-10Zm2 2l3 3v4'))
      .toStrictEqual([[0, 0], [10, 0], [10, 5], [0, 5], [2, 7], [5, 10], [5, 14]])
    expect(geometry.numbers('M1.5 -2e-1L.25 3')).toStrictEqual([1.5, -0.2, 0.25, 3])
  })

  it('recovers the scale and the shift carrying one set of points onto another', () => {
    const fit = geometry.similarity([[[0, 0], [10, 20]], [[1, 0], [12, 20]], [[0, 1], [10, 22]]])
    expect([fit.s, fit.tx, fit.ty].map(value => Math.round(value * 1e9) / 1e9)).toStrictEqual([2, 10, 20])
  })

  it('draws a curve from the first point to the last, through every point between', () => {
    const points = [[0, 0], [10, 5], [20, 0], [30, 5]] as const
    const curve  = geometry.spline(points, 7)
    expect([curve[0], curve[2], curve[4], curve.at(-1)]).toStrictEqual([[0, 0], [10, 5], [20, 0], [30, 5]])
  })

  it.each([
    { n: 7, outline: 'a long box, taking one from a long edge', points: [[0, 0], [10, 0], [10, 1], [0, 1]] },
    { n: 5, outline: 'a square, adding one to an edge', points: [[0, 0], [1, 0], [1, 1], [0, 1]] }
  ] as const)('spaces $n points along $outline, every corner kept', ({ n, points }) => {
    const spaced  = geometry.around(points, n).map(String)
    const corners = points.map(String)
    expect([spaced.length, corners.filter(corner => spaced.includes(corner))]).toStrictEqual([n, corners])
  })

  it('cuts a card out of the whole frame, its corners at the cards’ radius', () => {
    const cut = geometry.cutOut(100, 200, 300, 150)
    expect(cut.startsWith('M-10 -10H1610V910H-10Z')).toBe(true)
    expect(cut).toContain('M116 200H384A16 16 0 0 1 400 216')
  })
})
