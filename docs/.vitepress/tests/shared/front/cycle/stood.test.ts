import { describe, expect, it } from 'vitest'

import { Stood } from '../../../../lib/shared/front/cycle/stood.ts'

const STOOD = new Stood([1000, 700], 2, [10, 20], [30, 400])

/**
 * A box of the widget, its top-left corner at (100, 200) on the screen inside a
 * border one pixel wide, standing a fraction of a pixel wider than a whole number,
 * which its `clientWidth` and `clientHeight` round away.
 */
const BOX = {
  clientHeight          : 698,
  clientLeft            : 1,
  clientTop             : 1,
  clientWidth           : 998,
  getBoundingClientRect : () => ({ height: 700.5, left: 100, top: 200, width: 1000.4 })
} as unknown as Element

/**
 * The ruler's drawing, standing `width` pixels wide and 120 high at (150, 600) on
 * the screen.
 */
const rulerOf = (width: number): Element =>
  ({ getBoundingClientRect: () => ({ height: 120, left: 150, top: 600, width }) }) as unknown as Element
const RULED = rulerOf(640)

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
    const stood = Stood.measured(BOX, drawing({ a: 1.5, e: 121, f: 231 }), RULED, 640)!
    expect([stood.size, stood.scale, stood.plate, stood.ruler])
      .toStrictEqual([[998.4, 698.5], 1.5, [20, 30], [49, 399]])
  })

  it.each([
    { matrix: null, why: 'no matrix' },
    { matrix: { a: 0, e: 0, f: 0 }, why: 'a plate with no width' }
  ])('measures nothing with $why', ({ matrix }) => {
    expect(Stood.measured(BOX, drawing(matrix), RULED, 640)).toBeUndefined()
  })

  it.each([
    { at: [0, 0], stands: [49, 399], width: 260 },
    { at: [260, 120], stands: [309, 519], width: 260 },
    { at: [0, 0], stands: [49, 407.3077], width: 224 },
    { at: [260, 120], stands: [273, 510.6923], width: 224 },
    { at: [130, 60], stands: [161, 459], width: 224 }
  ] as const)('stands $at of a ruler 260 units wide in $width pixels at $stands', ({ at, stands, width }) => {
    const [x, y] = Stood.measured(BOX, drawing({ a: 1, e: 0, f: 0 }), rulerOf(width), 260)!.ruled(at)
    expect(x).toBeCloseTo(stands[0], 3)
    expect(y).toBeCloseTo(stands[1], 3)
  })
})
