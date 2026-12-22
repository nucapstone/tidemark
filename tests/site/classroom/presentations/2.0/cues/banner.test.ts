// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { OPENING } from '../../../../../../docs/classroom/presentations/2.0/slides/opening.ts'
import { staged, staging, test } from '../../../../common/presentations/stage.ts'

const shown = (svg: SVGSVGElement): string[] =>
  [...svg.querySelectorAll<SVGTextElement>('.tk-byline-name')].map(name => name.style.opacity)

describe('the 2.0 opening banner', () => {
  test.for([
    { beat: 0, opacity: '1' },
    { beat: 2, opacity: '0' }
  ])('holds the team’s names at opacity $opacity on beat $beat', ({ beat, opacity }) => {
    staging()
    const scene = staged(OPENING)
    scene.go(beat, true)
    expect(shown(scene.svg)).toStrictEqual([opacity, opacity, opacity])
  })
})
