// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { ordered } from '../../../../../../docs/classroom/presentations/2.0/cues/carried.ts'
import { CLOSING_CUE } from '../../../../../../docs/classroom/presentations/2.0/cues/closing.ts'
import { CLOSING } from '../../../../../../docs/classroom/presentations/2.0/slides/closing.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/** A letter `d` out from the impact along the unit direction (`ux`, `uy`). */
const letter = (d: number, ux: number, uy: number) => ({ d, ux, uy, x: 800 + d * ux, y: 450 + d * uy })

describe('the letters the last drop carries', () => {
  test('each holds the nearest letter ahead on its line from the impact, whatever its row', () => {
    const [near, mid, far, aside] = [
      letter(100, 0.6, 0.8),
      letter(160, 0.6, 0.8),
      letter(300, 0.6, 0.8),
      letter(200, 1, 0)
    ]
    ordered<typeof near & { next?: typeof near }>([near, far, aside, mid])
    expect([near, mid, far, aside].map(p => (p as { next?: object }).next)).toEqual([mid, far, undefined, undefined])
  })
})

describe('the last drop’s copies', () => {
  test('are added once every box has been read, so the drawing is laid out once', () => {
    staging()
    const scene = staged(CLOSING, framed())
    scene.go(scene.last, true)
    const added = () => scene.svg.querySelectorAll('[data-cue="closing"] g > g').length
    const addedAtRead: number[] = []
    vi.spyOn(SVGGraphicsElement.prototype, 'getBBox').mockImplementation(() => {
      addedAtRead.push(added())
      return { height: 10, width: 10, x: 0, y: 0 } as DOMRect
    })
    const drawing = CLOSING_CUE.draw(scene.svg)
    const copied = added()
    drawing.dispose()
    expect([copied > 0, Math.max(...addedAtRead)]).toEqual([true, 0])
  })
})

describe('the last drop’s water', () => {
  test('is a three-stop wash, so the end card shows through it', () => {
    staging()
    const scene = staged(CLOSING, framed())
    scene.go(scene.last, true)
    const drawing = CLOSING_CUE.draw(scene.svg)
    drawing.frame(1000)
    const gradient = scene.svg.querySelector('[data-cue="closing"] radialGradient')
    const water = scene.svg.querySelectorAll(`[data-cue="closing"] path[fill="url(#${gradient?.id})"]`)
    drawing.dispose()
    expect([water.length, gradient?.querySelectorAll('stop').length]).toEqual([1, 3])
  })
})
