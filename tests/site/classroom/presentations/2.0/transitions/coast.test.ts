// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { ROW } from '../../../../../../docs/classroom/presentations/2.0/slides/next-data.ts'
import { BOX } from '../../../../../../docs/classroom/presentations/stage/schemas.ts'
import { moving } from '../../../../common/presentations/gaps.ts'
import { test } from '../../../../common/presentations/stage.ts'

describe('slide 12’s rail bending into the coast', () => {
  test('starts as the rail with a ring at each of the ten passes, in place of the slide’s own', () => {
    const { outgoing, paint, veil } = moving(12)
    paint(0)
    const { points } = veil.querySelector('polyline')!
    const ends = [points.getItem(0), points.getItem(points.numberOfItems - 1)]
    const rings = [...veil.querySelectorAll('circle')]
    const across = rings.map(ring => Number(ring.getAttribute('cx'))).toSorted((a, b) => a - b)
    expect([
      ends.map(({ x }) => Math.round(x)),
      [rings.length, across[0], across.at(-1)],
      outgoing.querySelector<SVGPathElement>(`path[d^="M${ROW.rail} "]`)!.style.visibility
    ]).toStrictEqual([[ROW.rail, BOX.right], [10, ROW.hub0, ROW.newHub], 'hidden'])
  })

  test.for([
    { at: 0.999, shown: 'hidden' },
    { at: 1, shown: '' }
  ])('leaves slide 13’s own shore line “$shown” at $at of its run', ({ at, shown }) => {
    const { incoming, paint } = moving(12)
    paint(at)
    expect(incoming.querySelector<SVGElement>('[data-mark=trace]')!.style.visibility).toBe(shown)
  })

  test('ends bent off the straight line, every bead gone and the slide settled', () => {
    const { incoming, paint, veil } = moving(12)
    paint(0.999)
    const { points } = veil.querySelector('polyline')!
    const line = Array.from({ length: points.numberOfItems }, (_, i) => points.getItem(i))
    const [first, last] = [line[0]!, line.at(-1)!]
    const off = line.map(({ x, y }) =>
      Math.abs(y - first.y - ((last.y - first.y) * (x - first.x)) / (last.x - first.x))
    )
    expect([
      Math.max(...off) > 20,
      [...veil.querySelectorAll('circle')].filter(bead => bead.style.display !== 'none'),
      [Number(incoming.style.opacity), incoming.style.transform.startsWith('scale(1.0000')]
    ]).toStrictEqual([true, [], [1, true]])
  })
})
