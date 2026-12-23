// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { arrived, pulse, settle } from '../../../../../../docs/classroom/presentations/2.0/slides/next-bars.ts'
import { RECORDING, SAID } from '../../../../../../docs/classroom/presentations/2.0/slides/next-said.ts'
import { NEXT } from '../../../../../../docs/classroom/presentations/2.0/slides/next.ts'
import type { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * Slide 12 played along `beat` until its clock reads `at`.
 */
function played(at: number, beat: number): Scene {
  staging()
  const scene = staged(NEXT, framed())
  const opened = performance.now()
  scene.go(beat, false, opened)
  scene.frame(opened + (at - RECORDING.starts[beat]!) * 1000)
  return scene
}

describe('Port Clyde’s bar on slide 12', () => {
  test('stands from the first frame, as the change into the slide leaves it', () => {
    const bar = played(0, 0).svg.querySelector('path[fill*=mixed]')!.parentElement!
    expect([bar.getAttribute('opacity'), bar.getAttribute('transform')]).toStrictEqual([null, null])
  })

  test.for([
    { at: SAID.together + 0.05, shown: '1.00' },
    { at: SAID.together + 0.15, shown: '0.00' }
  ])('gives way to its two parts at once, $shown of it left at $at', ({ at, shown }, { expect }) => {
    const whole = played(at, 1).svg.querySelector('path[fill*=mixed]')!
    expect(whole.getAttribute('opacity')).toBe(shown)
  })
})

describe('a mark arriving on slide 12', () => {
  test('is as strong as it is far along, over half a second', () => {
    const part = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    settle(part, arrived(3.75, 3.5), 12)
    expect([part.getAttribute('opacity'), part.getAttribute('transform')]).toStrictEqual([
      '0.88',
      'translate(0.0 1.5) scale(1.000 1.000)'
    ])
  })
})

describe('a mark flashing once on slide 12', () => {
  test.for([
    { at: 0.125, strength: 0.125 },
    { at: 0.375, strength: 0.875 },
    { at: 0.5, strength: 1 },
    { at: 0.875, strength: 0.125 }
  ])('eases in and out over each half, $strength of it at $at of its length', ({ at, strength }, { expect }) => {
    expect(pulse(at, 0, 1)).toBeCloseTo(strength)
  })
})

describe('the glint on slide 12', () => {
  test('keeps the voice’s pace, so the last frame leaves both parts flat', () => {
    staging()
    const scene = staged(NEXT, framed())
    scene.go(scene.last, true)
    const glint = scene.svg.querySelector('rect[fill*=shine]')!
    expect(Number(glint.getAttribute('y'))).toBeGreaterThan(570)
  })
})
