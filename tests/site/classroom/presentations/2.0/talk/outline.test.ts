// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { OUTLINE } from '../../../../../../docs/classroom/presentations/2.0/talk/outline.ts'
import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { GAPS } from '../../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import { TURNS } from '../../../../../../docs/classroom/presentations/2.0/transitions/turns.ts'

describe('the talk’s drawing-free data', () => {
  it('counts one chapter a drawing and one change between each pair', () => {
    expect([SLIDES.length, GAPS.length]).toStrictEqual([OUTLINE.length, TURNS.length])
  })

  it.each(OUTLINE.map((chapter, index) => Object.assign({ index }, chapter)))(
    'names $name and its beats as its drawing does',
    ({ beats, index, name, recording }) => {
      const { slide } = SLIDES[index]!
      expect([name, beats, recording.starts.length]).toStrictEqual([slide.name, slide.beats, slide.beats.length])
    }
  )
})
