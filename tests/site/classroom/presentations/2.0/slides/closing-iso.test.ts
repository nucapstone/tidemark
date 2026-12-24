import { describe, expect, it } from 'vitest'

import { contours } from '../../../../../../docs/classroom/presentations/2.0/slides/closing-iso.ts'

const LATTICE = { height: 200, step: 2, width: 200, x: 0, y: 0 }
const SQUARE = 'M60,60L140,60L140,140L60,140Z'

/** The farthest any vertex of `path` stands from `level` off the square. */
function strayed(path: string, level: number): number {
  const vertices = [...path.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/gu)].map(([, x, y]) => [Number(x), Number(y)])
  return Math.max(
    ...vertices.map(([x, y]) => {
      const out = [Math.abs(x! - 100) - 40, Math.abs(y! - 100) - 40] as const
      const away = Math.hypot(Math.max(out[0], 0), Math.max(out[1], 0)) + Math.min(Math.max(...out), 0)
      return Math.abs(away - level)
    })
  )
}

describe('the closing chart’s contours', () => {
  it.each([4, 21, 48, -14, -35])('traces one closed loop %s units off a square island', level => {
    const path = contours(SQUARE, LATTICE)(level)
    expect([path.match(/M/gu)?.length, path.match(/Z/gu)?.length, strayed(path, level) < 0.6]).toEqual([1, 1, true])
  })

  it('reads nothing farther inland than the land reaches', () => {
    expect(contours(SQUARE, LATTICE)(-45)).toBe('')
  })
})
