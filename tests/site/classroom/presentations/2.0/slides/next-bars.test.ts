// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { NEXT } from '../../../../../../docs/classroom/presentations/2.0/slides/next.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

describe('the glint on slide 12', () => {
  test('keeps the voice’s pace, so the last frame leaves both parts flat', () => {
    staging()
    const scene = staged(NEXT, framed())
    scene.go(scene.last, true)
    const glint = scene.svg.querySelector('rect[fill*=shine]')!
    expect(Number(glint.getAttribute('y'))).toBeGreaterThan(570)
  })
})
