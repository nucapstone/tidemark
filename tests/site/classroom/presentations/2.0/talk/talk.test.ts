// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { TALK } from '../../../../../../docs/classroom/presentations/2.0/talk/talk.ts'

describe('the 2.0 talk', () => {
  it('plays the thirteen slides in order, each with its speaker', () => {
    expect(TALK.slides.map(({ slide, speaker }) => [slide.name, speaker])).toStrictEqual([
      ['Opening', 'emma'],
      ['Who reads Maine\'s tide', 'kaylee'],
      ['One number, read two ways', 'emma'],
      ['What others measured', 'emma'],
      ['What the lab told us', 'james'],
      ['Where SWOT sees Maine', 'kaylee'],
      ['From a pass to one residual', 'kaylee'],
      ['A small, steady offset', 'james'],
      ['8 of 17 targets within 5 cm', 'emma'],
      ['The big misses are the gauges', 'kaylee'],
      ['What didn’t work, and why', 'james'],
      ['Where this goes next', 'emma'],
      ['Closing', 'james']
    ])
  })

  it('carries one transition into each slide after the first, each with a voice the talk declares', () => {
    expect(TALK.gaps).toHaveLength(TALK.slides.length - 1)
    expect(TALK.gaps.filter(gap => !(gap.cue in TALK.sounds.transitions))).toStrictEqual([])
    expect(Object.keys(TALK.sounds.cues).toSorted())
      .toStrictEqual([TALK.closing.voice, TALK.opening.voice].toSorted())
  })

  it('names every beat of every slide', () => {
    expect(TALK.slides.map(({ slide }) => slide.beats.length))
      .toStrictEqual([3, 4, 5, 5, 4, 4, 5, 4, 5, 6, 5, 4, 3])
    expect(TALK.slides.flatMap(({ slide }) => slide.beats).filter(beat => beat.length === 0)).toStrictEqual([])
  })
})
