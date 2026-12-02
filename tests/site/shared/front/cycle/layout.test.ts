// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { Layout }   from '../../../../../docs/.vitepress/lib/shared/front/cycle/layout.ts'
import { Network }  from '../../../../../docs/.vitepress/lib/shared/front/cycle/network.ts'
import { SETTLING } from '../../../../../docs/.vitepress/lib/shared/front/cycle/schemas.ts'

const NETWORK   = new Network()
const { marks } = SETTLING

/**
 * The plate's drawing as the page lays it out, 500 pixels tall at `scale`
 * pixels to a unit of the plate, since happy-dom lays out nothing.
 */
function drawing(scale: number): SVGSVGElement {
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  element.getBoundingClientRect = () => DOMRect.fromRect({ height: 500, width: 640 * scale, x: 40, y: 30 })
  element.getScreenCTM          = () => DOMMatrix.fromMatrix({ a: scale, d: scale, e: 40, f: 30 })
  return element
}

describe('the plate at its own size', () => {
  const resting = new Layout(NETWORK.plate)

  it('spans one unit of the plate to a pixel, shows the plate whole, and shrinks nothing', () => {
    expect([resting.unit, resting.shrink, resting.shown]).toStrictEqual([1, 1, { height: 400, top: 0 }])
  })

  it('sizes a dot, a gap’s halo, and each ring as the marks set them', () => {
    expect([resting.dot, resting.gap, resting.ring(0), resting.ring(2)])
      .toStrictEqual([marks.dot, marks.gap, marks.ring, marks.ring + 2 * marks.step])
  })
})

describe('the plate as the page lays it out', () => {
  it('reads the scale the drawing is set at', () => {
    expect(Layout.measured(NETWORK.plate, drawing(0.5)).unit).toBe(2)
  })

  it.each([
    { scale: 0.7, shrink: 448 / marks.wide },
    { scale: 0.25, shrink: marks.small }
  ])('keeps a mark one size on the screen, shrinking it to $shrink on a plate drawn at $scale', ({ scale, shrink }) => {
    const layout = Layout.measured(NETWORK.plate, drawing(scale))
    expect(layout.shrink).toBeCloseTo(shrink)
    expect(layout.ring(1) * scale).toBeCloseTo((marks.ring + marks.step) * shrink)
    expect(layout.dot * scale).toBeCloseTo(marks.dot * Math.max(marks.least, shrink))
    expect(layout.gap * scale).toBeCloseTo(marks.gap * shrink)
  })

  it('shows the coast above and below the plate where the drawing stands taller than it', () => {
    expect(Layout.measured(NETWORK.plate, drawing(0.5)).shown).toStrictEqual({ height: 1000, top: -300 })
  })

  it('stands the plate at its own size where the page has not laid the drawing out', () => {
    const unlaid = drawing(1)
    unlaid.getScreenCTM = () => null
    expect(Layout.measured(NETWORK.plate, unlaid).unit).toBe(1)
  })
})
