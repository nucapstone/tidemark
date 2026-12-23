// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

import { carriedWest, coastOf, veilOf } from '../../../../../../docs/classroom/presentations/2.0/slides/data-veil.ts'

import type { Mark } from '../../../../../../docs/classroom/presentations/2.0/slides/data-dots.ts'
import type * as site from '../../../../../../docs/classroom/presentations/stage/site.ts'
import type { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'

describe('the ground slide 6 lays past where its land data ends', () => {
  it('carries the points on the western edge out, and no other', () => {
    expect(carriedWest('M2,0L2,5L4,4L6,0ZM3,1L4,1L4,2Z', -9)).toBe('M-9,0L-9,5L4,4L6,0ZM3,1L4,1L4,2Z')
  })
})

describe('the veil over slide 6’s map', () => {
  it('is cut 30 units past the box round the Kennebec’s gauges, its corners rounded by as much', () => {
    const roundRect = vi.fn<Path2D['roundRect']>()
    vi.stubGlobal(
      'Path2D',
      class {
        arc = vi.fn<Path2D['arc']>()
        moveTo = vi.fn<Path2D['moveTo']>()
        roundRect = roundRect
      }
    )
    const ink = {
      canvas: document.createElement('canvas'),
      drawImage: vi.fn<() => void>(),
      fill: vi.fn<() => void>(),
      getTransform: () => ({ a: 2 }),
      setTransform: vi.fn<() => void>(),
      stroke: vi.fn<() => void>()
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ink as unknown as CanvasRenderingContext2D)
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const land = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    land.setAttribute('clip-path', 'url(#land)')
    land.setAttribute('d', 'M0,0L0,900L1600,900Z')
    land.style.fill = 'rgb(1, 2, 3)'
    svg.append(land)
    document.body.append(svg)
    const sc = { el: () => document.createElementNS('http://www.w3.org/2000/svg', 'image') } as unknown as Scene
    const marks = [
      { gap: true, x: 100, y: 200 },
      { gap: false, x: 900, y: 700 },
      { gap: true, x: 160, y: 260 }
    ]
    const boxes = { box: [0, 0, 1600, 900], panel: [0, 0, 1600, 900] } as const

    veilOf(sc, { world: svg } as unknown as site.Plated, land, marks as unknown as Mark[], boxes)()

    expect(roundRect).toHaveBeenCalledExactlyOnceWith(70, 170, 120, 120, 30)
  })
})

describe('the coast slide 6’s veil is cut along', () => {
  it.each([
    {
      line: 'M0,5L4,4L6,0',
      shore: 'M0,0L0,5L4,4L6,0Z',
      title: 'leaves out the edges that crop the land along its bounding box'
    },
    {
      line: 'M1,5L1,3L0,5L4,4L6,0L5,2L6,2',
      shore: 'M0,5L4,4L6,0L5,2L6,2L6,5L1,5L1,3Z',
      title: 'keeps a run between two crops whole through the ring’s first point'
    },
    {
      line: 'M0,0L4,9L9,5ZM2,2L3,2L3,3Z',
      shore: 'M0,0L4,9L9,5ZM2,2L3,2L3,3Z',
      title: 'keeps a ring whole where none of its edges crops it'
    }
  ])('$title', ({ line, shore }) => {
    expect(coastOf(shore)).toBe(line)
  })
})
