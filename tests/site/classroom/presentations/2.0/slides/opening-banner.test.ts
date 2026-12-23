// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { SAID, heard } from '../../../../../../docs/classroom/presentations/2.0/slides/opening-said.ts'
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

describe('the clock of the banner’s light', () => {
  test.for([
    { at: 'the slide’s first moment', ms: 0, run: 0 },
    { at: 'the second beat', ms: 8870, run: 8460 },
    { at: 'the third beat', ms: 17_410, run: 16_650 },
    { at: 'the last word', ms: 28_510, run: 27_180 },
    { at: 'a second past the last word', ms: 29_510, run: 28_180 }
  ])('stands where the recording does at $at', ({ ms, run }) => {
    expect(heard(ms)).toBeCloseTo(run, 6)
  })
})

describe('the words slide 1’s motions start on', () => {
  test.for([
    { second: 5.85, word: 'tidemark' },
    { second: 7.51, word: 'emma' },
    { second: 8.85, word: 'kaylee' },
    { second: 10.05, word: 'james' },
    { second: 12.92, word: 'baranes' },
    { second: 17.15, word: 'lowcost' },
    { second: 17.92, word: 'gauges' }
  ] as const)('starts on $word at $second s of the recorded talk', ({ second, word }) => {
    // The cue uncovers the slide 3.2 s into the recorded talk
    expect(heard(SAID[word] * 1000) / 1000 + 3.2).toBeCloseTo(second, 6)
  })
})
