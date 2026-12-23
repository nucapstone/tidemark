// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { TILT, tilter } from '../../../../../../docs/classroom/presentations/2.0/slides/data-tilt.ts'
import type { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'

describe('the drawing slide 6 tips its map in', () => {
  it('isolates its layer again after the stage clears the layer’s style', () => {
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

    tilt(TILT.angle)
    layer.removeAttribute('style')
    tilt(TILT.angle)

    expect(layer.style.isolation).toBe('isolate')
  })

  it('cuts the tipped map at its drawing’s own edges', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const g = (): SVGGElement => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      svg.append(node)
      return node
    }
    document.createElement('div').append(svg)
    const group = g()
    group.setAttribute('mask', 'url(#panel)')
    const sc = { g, svg } as unknown as Scene

    tilter(sc, [800, 450], { left: 60, top: 45 }, group, [500, 160, 1100, 740])(TILT.angle)

    expect((group.parentNode as SVGSVGElement).style.overflow).toBe('hidden')
  })
})
