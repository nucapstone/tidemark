// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'

import * as eased from '../../../../../../docs/classroom/presentations/2.0/slides/eased.ts'

describe('the curves slide 8 moves on', () => {
  test.for([
    { ease: eased.glide, name: 'glide' },
    { ease: eased.quadIn, name: 'quadIn' },
    { ease: eased.quadOut, name: 'quadOut' },
    { ease: eased.quadInOut, name: 'quadInOut' },
    { ease: eased.cubicIn, name: 'cubicIn' }
  ])('$name runs from none to all without turning back', ({ ease }) => {
    const path = Array.from({ length: 21 }, (_, k) => ease(k / 20))
    expect([ease(-1), path[0], path.at(-1), ease(2)]).toStrictEqual([0, 0, 1, 1])
    expect(path).toStrictEqual(path.toSorted((a, b) => a - b))
  })

  test('glides most of the way in the first third of its time', () => {
    expect(eased.glide(1 / 3)).toBeGreaterThan(0.8)
  })

  test('rests until a spring is released, then overshoots and settles', () => {
    const path = Array.from({ length: 200 }, (_, k) => eased.sprung(k / 100, 0.5, 0.3, 0.6))
    expect([path[0], path[50], Math.max(...path) > 1, path.at(-1)!.toFixed(2)]).toStrictEqual([0, 0, true, '1.00'])
  })

  test('passes through its stops one equal span at a time', () => {
    const at = (now: number): number => eased.through(now, 1, 2, [2, 6, 4], eased.quadInOut)
    expect([0, 1, 2, 3, 4].map(at)).toStrictEqual([2, 2, 6, 4, 4])
  })

  test('lifts a part into place as it fades in', () => {
    const part = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    const read = (now: number): (string | null)[] => {
      eased.lift(part, now, 1, 12)
      return [part.getAttribute('opacity'), part.getAttribute('transform')]
    }
    expect([read(1), read(9)]).toStrictEqual([
      ['0.00', 'translate(0 12.0)'],
      ['1.00', 'translate(0 0.0)']
    ])
  })
})
