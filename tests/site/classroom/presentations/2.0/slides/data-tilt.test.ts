// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { TILT, tilter } from '../../../../../../docs/classroom/presentations/2.0/slides/data-tilt.ts'
import type { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'

/**
 * A map masked to its panel, on a drawing in a layer of its own, with what tips
 * it.
 */
function tipping() {
  const layer = document.createElement('div')
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  layer.append(svg)
  const g = (): SVGGElement => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    svg.append(node)
    return node
  }
  const group = g()
  group.setAttribute('mask', 'url(#panel)')
  const sc = { g, svg } as unknown as Scene
  const tilt = tilter(sc, [800, 450], { left: 60, top: 45 }, group, [500, 160, 1100, 740])
  return { group, layer, svg, tilt }
}

describe('the drawing slide 6 tips its map in', () => {
  it('isolates its layer again after the stage clears the layer’s style', () => {
    const { layer, tilt } = tipping()

    tilt(TILT.angle)
    layer.removeAttribute('style')
    tilt(TILT.angle)

    expect(layer.style.isolation).toBe('isolate')
  })

  it('gives the map its own mask and place back once it lies level', () => {
    const { group, svg, tilt } = tipping()

    tilt(TILT.angle)
    tilt(0)

    expect([group.parentNode === svg, group.getAttribute('mask')]).toStrictEqual([true, 'url(#panel)'])
  })

  it('hides the tipped drawing’s frame once the map lies flat', () => {
    const { layer, tilt } = tipping()
    const frame = layer.lastElementChild as HTMLElement

    tilt(TILT.angle)
    const tipped = frame.style.display
    tilt(0)

    expect([tipped, frame.style.display]).toStrictEqual(['', 'none'])
  })

  it('cuts the tipped map at its drawing’s own edges', () => {
    const { group, tilt } = tipping()

    tilt(TILT.angle)

    expect((group.parentNode as SVGSVGElement).style.overflow).toBe('hidden')
  })
})
