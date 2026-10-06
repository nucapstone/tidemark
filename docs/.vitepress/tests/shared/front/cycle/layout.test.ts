// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { Layout }   from '../../../../lib/shared/front/cycle/layout.ts'
import { Network }  from '../../../../lib/shared/front/cycle/network.ts'
import { Ruler }    from '../../../../lib/shared/front/cycle/ruler.ts'
import { SETTLING } from '../../../../lib/shared/front/cycle/schemas.ts'

const NETWORK   = new Network()
const { marks } = SETTLING

/**
 * An element laid out in the window as `rect` gives it, since happy-dom lays
 * out nothing.
 */
function laid<T extends Element>(element: T, x: number, y: number, width: number, height: number): T {
  element.getBoundingClientRect = () => DOMRect.fromRect({ height, width, x, y })
  return element
}

/**
 * The widget laid out with its box at the window's corner, the plate's drawing
 * 40 pixels in and 30 down at `scale` pixels to a unit of the plate, and the
 * ruler `across` pixels wide beneath it.
 */
function widget(scale: number, across = 640) {
  const box     = laid(document.createElement('div'), 0, 0, 1000, 600)
  const drawing = laid(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), 40, 30, 640 * scale, 500)
  const ruled   = laid(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), 20, 480, across, 106)
  drawing.getScreenCTM = () => DOMMatrix.fromMatrix({ a: scale, d: scale, e: 40, f: 30 })
  return { box, drawing, ruled }
}

describe('the plate at its own size', () => {
  const resting = new Layout(NETWORK.plate)

  it('spans one unit of the plate to a pixel, shows the plate whole, and shrinks nothing', () => {
    expect([resting.unit, resting.shrink, resting.shown]).toStrictEqual([1, 1, { height: 400, top: 0 }])
    expect(resting.box).toStrictEqual([NETWORK.plate.width, NETWORK.plate.height])
  })

  it('maps a point of the plate and of the ruler to itself', () => {
    expect([resting.placed([12, 34]), resting.ruled([5, 6])]).toStrictEqual([[12, 34], [5, 6]])
  })

  it('sizes a dot, a gap’s halo, and each ring as the marks set them', () => {
    expect([resting.dot, resting.gap, resting.ring(0), resting.ring(2)])
      .toStrictEqual([marks.dot, marks.gap, marks.ring, marks.ring + 2 * marks.step])
  })
})

describe('the plate as the page lays it out', () => {
  it('reads the scale the drawing is set at, and maps the plate into the widget’s box', () => {
    const layout = Layout.measured(NETWORK.plate, new Ruler(NETWORK, 640), widget(0.5))
    expect([layout.unit, layout.placed([100, 100]), layout.box]).toStrictEqual([2, [90, 80], [1000, 600]])
  })

  it.each([
    { scale: 0.7, shrink: 448 / marks.wide },
    { scale: 0.25, shrink: marks.small }
  ])('keeps a mark one size on the screen, shrinking it to $shrink on a plate drawn at $scale', ({ scale, shrink }) => {
    const layout = Layout.measured(NETWORK.plate, new Ruler(NETWORK, 640), widget(scale))
    expect(layout.shrink).toBeCloseTo(shrink)
    expect(layout.ring(1) * scale).toBeCloseTo((marks.ring + marks.step) * shrink)
    expect(layout.dot * scale).toBeCloseTo(marks.dot * Math.max(marks.least, shrink))
    expect(layout.gap * scale).toBeCloseTo(marks.gap * shrink)
  })

  it('shows the coast above and below the plate where the drawing stands taller than it', () => {
    const tall = Layout.measured(NETWORK.plate, new Ruler(NETWORK, 640), widget(0.5))
    expect(tall.shown).toStrictEqual({ height: 1000, top: -300 })
  })

  it('maps the ruler into the box, set in the middle of its drawing where the drawing is wider', () => {
    const ruler  = new Ruler(NETWORK, 200)
    const layout = Layout.measured(NETWORK.plate, ruler, widget(1, 200))
    const scale  = 200 / ruler.width
    expect(layout.ruled([0, 0])).toStrictEqual([20, 480 + (106 - SETTLING.ruler.height * scale) / 2])
  })

  it('stands the plate at its own size where the page has not laid the drawing out', () => {
    const parts = widget(1)
    parts.drawing.getScreenCTM = () => null
    expect(Layout.measured(NETWORK.plate, new Ruler(NETWORK, 640), parts).unit).toBe(1)
  })
})
