import { describe, expect, it } from 'vitest'

import { Stood } from '../../../../lib/shared/front/cycle/stood.ts'

const STOOD = new Stood([1000, 700], 2, [10, 20], [30, 400])

/**
 * A box of the widget, its top-left corner at (100, 200) on the screen inside a
 * border one pixel wide.
 */
const BOX = {
  clientHeight          : 698,
  clientLeft            : 1,
  clientTop             : 1,
  clientWidth           : 998,
  getBoundingClientRect : () => ({ left: 100, top: 200 })
} as unknown as Element

/**
 * The ruler's drawing, standing at (150, 600) on the screen.
 */
const RULED = { getBoundingClientRect: () => ({ left: 150, top: 600 }) } as unknown as Element

/**
 * The plate's drawing, its screen matrix `matrix`.
 */
const drawing = (matrix: { a: number, e: number, f: number } | null): SVGSVGElement =>
  ({ getScreenCTM: () => matrix }) as unknown as SVGSVGElement

describe('where the widget’s parts stand', () => {
  it('draws its lines one unit to a pixel', () => {
    expect(STOOD.viewBox).toBe('0 0 1000 700')
  })

  it.each([
    { at: [0, 0], plated: [10, 20], ruled: [30, 400] },
    { at: [5, 7], plated: [20, 34], ruled: [35, 407] }
  ] as const)('reads $at on the plate as $plated and on the ruler as $ruled', ({ at, plated, ruled }) => {
    expect([STOOD.plated(at), STOOD.ruled(at)]).toStrictEqual([plated, ruled])
  })

  it('measures from inside the box’s border, as the sheet of lines stands', () => {
    const stood = Stood.measured(BOX, drawing({ a: 1.5, e: 121, f: 231 }), RULED)!
    expect([stood.size, stood.scale, stood.plate, stood.ruler])
      .toStrictEqual([[998, 698], 1.5, [20, 30], [49, 399]])
  })

  it.each([
    { matrix: null, why: 'no matrix' },
    { matrix: { a: 0, e: 0, f: 0 }, why: 'a plate with no width' }
  ])('measures nothing with $why', ({ matrix }) => {
    expect(Stood.measured(BOX, drawing(matrix), RULED)).toBeUndefined()
  })
})
