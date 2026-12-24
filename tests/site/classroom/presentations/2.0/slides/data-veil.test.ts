// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

import {
  carriedWest,
  veilAhead,
  veilOf
} from '../../../../../../docs/classroom/presentations/2.0/slides/data-veil-still.ts'
import { coastOf, inked } from '../../../../../../docs/classroom/presentations/2.0/slides/data-veil.ts'

import type { Mark } from '../../../../../../docs/classroom/presentations/2.0/slides/data-dots.ts'
import type * as site from '../../../../../../docs/classroom/presentations/stage/site.ts'
import type { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'

const BOXES = { ashore: 900, box: [0, 0, 1600, 900], panel: [0, 0, 1600, 900] } as const

/** A worker that fails as it starts. */
function failing(): void {
  vi.stubGlobal('OffscreenCanvas', vi.fn<() => void>())
  vi.stubGlobal(
    'Worker',
    vi.fn(function () {
      return {
        postMessage: vi.fn<() => void>(),
        terminate: vi.fn<() => void>(),

        addEventListener(type: string, listener: () => void): void {
          if (type === 'error') queueMicrotask(listener)
        }
      }
    })
  )
}

/** Gives the page a canvas it can draw the veil on, returning the call that rounds the cut's corners. */
function penned() {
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
  return roundRect
}

/** A worker that answers each veil posted to it with a picture, keeping what was posted. */
function workers(): unknown[] {
  const posted: unknown[] = []
  vi.stubGlobal('OffscreenCanvas', vi.fn<() => void>())
  vi.stubGlobal(
    'Worker',
    vi.fn(function () {
      let answer: ((message: { data: Blob }) => void) | undefined
      return {
        terminate: vi.fn<() => void>(),

        addEventListener(type: string, listener: (message: { data: Blob }) => void): void {
          if (type === 'message') answer = listener
        },

        postMessage(job: unknown): void {
          posted.push(job)
          queueMicrotask(() => answer?.({ data: new Blob() }))
        }
      }
    })
  )
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:veil')
  return posted
}

/** Slide 6's veil over a land of `shore`, its still and its painter. */
function veiled(shore: string): { still: SVGElement; paint: () => void } {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const land = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  land.setAttribute('class', 'tk-dt-shore')
  land.setAttribute('clip-path', 'url(#land)')
  land.setAttribute('d', shore)
  svg.append(land)
  document.body.append(svg)
  const still = document.createElementNS('http://www.w3.org/2000/svg', 'image')
  const sc = { el: () => still } as unknown as Scene
  const marks = [{ gap: true, x: 100, y: 200 }] as unknown as Mark[]
  return { paint: veilOf(sc, { world: svg } as unknown as site.Plated, land, marks, BOXES), still }
}

/** Gives the land of slide 6 a fill, as its sheet does. */
function sheeted(): void {
  const sheet = document.createElement('style')
  sheet.textContent = '.tk-dt-shore { fill: rgb(1, 2, 3); }'
  document.head.append(sheet)
}

describe('the ground slide 6 lays past where its land data ends', () => {
  it('carries the points on the western edge out, and no other', () => {
    expect(carriedWest('M2,0L2,5L4,4L6,0ZM3,1L4,1L4,2Z', -9)).toBe('M-9,0L-9,5L4,4L6,0ZM3,1L4,1L4,2Z')
  })
})

describe('the veil over slide 6’s map', () => {
  it('is cut 30 units past the box round the Kennebec’s gauges, its corners rounded by as much', () => {
    const roundRect = penned()
    const marks = [
      { gap: true, x: 100, y: 200 },
      { gap: false, x: 900, y: 700 },
      { gap: true, x: 160, y: 260 }
    ]

    inked(() => document.createElement('canvas'), { ...BOXES, color: 'red', marks, shore: 'M0,0L0,900L1600,900Z' })

    expect(roundRect).toHaveBeenCalledExactlyOnceWith(70, 170, 120, 120, 30)
  })
})

describe('the picture of slide 6’s veil', () => {
  it('is drawn and encoded in a worker, its land’s fill read once a scheme', async () => {
    sheeted()
    const posted = workers()
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    const encoded = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    const computed = vi.spyOn(globalThis, 'getComputedStyle')
    const { paint, still } = veiled('M0,0L0,9L9,9Z')

    paint()
    paint()

    await vi.waitFor(() => expect(still.getAttribute('href')).toBe('blob:veil'))
    expect([posted.length, computed.mock.calls.length]).toEqual([1, 1])
    expect(context).not.toHaveBeenCalled()
    expect(encoded).not.toHaveBeenCalled()
  })

  it('is drawn once, ahead of the slide, for the slide to find', async () => {
    sheeted()
    const posted = workers()
    const shore = 'M0,0L0,8L8,8Z'

    await veilAhead(() => ({ ...BOXES, marks: [{ gap: true, x: 100, y: 200 }], shore }))
    expect(posted).toHaveLength(1)

    const { paint, still } = veiled(shore)
    paint()

    await vi.waitFor(() => expect(still.getAttribute('href')).toBe('blob:veil'))
    expect(posted).toHaveLength(1)
  })
})

describe('the picture of slide 6’s veil where its worker cannot start', () => {
  it('is drawn by the page', async () => {
    sheeted()
    failing()
    penned()
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => {
      done(new Blob())
    })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:page')
    const { paint, still } = veiled('M0,0L0,7L7,7Z')

    paint()

    await vi.waitFor(() => expect(still.getAttribute('href')).toBe('blob:page'))
  })

  it('is left out where the page cannot draw it either', async () => {
    sheeted()
    failing()
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const { paint, still } = veiled('M0,0L0,6L6,6Z')

    paint()

    await vi.waitFor(() => expect(context).toHaveBeenCalled())
    expect(still.hasAttribute('href')).toBe(false)
  })
})

describe('the worker that draws slide 6’s veil', () => {
  it('answers with nothing where its canvas is not encoded', async () => {
    penned()
    const ink = document.createElement('canvas').getContext('2d')
    const sheet = vi.fn<() => object>(function () {
      return { convertToBlob: () => Promise.reject(new Error('Not encoded')), getContext: () => ink }
    })
    const listen = vi.fn<(type: string, listener: (message: { data: unknown }) => void) => void>()
    const posted = vi.fn<(blob: Blob | null) => void>()
    vi.stubGlobal('addEventListener', listen)
    vi.stubGlobal('postMessage', posted)
    vi.stubGlobal('OffscreenCanvas', sheet)
    await import('../../../../../../docs/classroom/presentations/2.0/slides/data-veil.worker.ts')

    const veil = { ...BOXES, color: 'red', marks: [{ gap: true, x: 100, y: 200 }], shore: 'M0,0L0,5L5,5Z' }
    listen.mock.calls[0]![1]({ data: { canvas: sheet(), veil } })

    await vi.waitFor(() => expect(posted).toHaveBeenCalledExactlyOnceWith(null))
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
