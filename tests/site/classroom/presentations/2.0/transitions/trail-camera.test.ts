import { describe, expect, test } from 'vitest'

import * as trailCamera from '../../../../../../docs/classroom/presentations/2.0/transitions/trail-camera.ts'
import { LENS } from '../../../../../../docs/classroom/presentations/2.0/slides/residual-lens.ts'
import { H, W } from '../../../../../../docs/classroom/presentations/stage/schemas.ts'

/**
 * A coast of slide 6's gauges running up and to the east, and Bar Harbor on it.
 */
const BAY = [756, 489] as const
const GAUGES = [[420, 640], [488, 560], [540, 530], [600, 500], [680, 520], BAY, [900, 400]] as const

/**
 * The frame's center.
 */
const CENTER = [W / 2, H / 2] as const

const path = trailCamera.camera(BAY, GAUGES)

/**
 * How fast the view moves at `u` of its way, on each axis.
 */
const speed = (u: number, h = 1e-6): number[] =>
  [0, 1].map(i => (path.view(u + h)[i]! - path.view(u - h)[i]!) / (2 * h))

describe('the timing of the camera into slide 7', () => {
  test.for([
    [0, 0],
    [44, 0],
    [1012, 0.5],
    [1980, 1],
    [2200, 1]
  ] as const)('has come at %i ms %f of its way', ([ms, share]) => {
    expect(trailCamera.way(ms)).toBeCloseTo(share, 6)
  })

  test.for([
    [0, 1],
    [0.5, 1.9],
    [1, 7]
  ] as const)('draws slide 6 at %f of its way %f times its size', ([u, zoom]) => {
    expect(trailCamera.zoomAt(u)).toBeCloseTo(zoom, 2)
  })
})

describe('the path of the camera into slide 7', () => {
  test('follows the coast from the southernmost gauge to Bar Harbor', () => {
    expect([path.follow(0), path.follow(1)]).toEqual([
      [expect.closeTo(420, 6), expect.closeTo(640, 6)],
      [expect.closeTo(756, 6), expect.closeTo(489, 6)]
    ])
  })

  test('covers the coast at an even share of its length', () => {
    const steps = [0.1, 0.3, 0.5, 0.7].map(u => {
      const [a, b] = [path.follow(u), path.follow(u + 0.01)]
      return Math.hypot(b[0] - a[0], b[1] - a[1])
    })
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.02)
  })

  test('starts at rest on the frame’s center', () => {
    expect(path.view(0)).toEqual(CENTER)
    expect(Math.hypot(...speed(1e-5))).toBeLessThan(1)
  })

  test('carries Bar Harbor to the lens’s center', () => {
    const view = path.view(1)
    const drawn = [0, 1].map(i => CENTER[i]! + trailCamera.zoomAt(1) * (BAY[i]! - view[i]!))
    expect(drawn).toEqual([expect.closeTo(LENS.cx, 6), expect.closeTo(LENS.cy, 6)])
  })

  test('joins the coast run at 1.3 s with no step in place or speed', () => {
    const joined = trailCamera.way(1300)
    const [before, after] = [path.view(joined - 1e-6), path.view(joined + 1e-6)]
    expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(0.01)
    const [slow, fast] = [speed(joined - 1e-4), speed(joined + 1e-4)]
    expect(Math.hypot(fast[0]! - slow[0]!, fast[1]! - slow[1]!)).toBeLessThan(0.01 * Math.hypot(...fast))
  })
})
