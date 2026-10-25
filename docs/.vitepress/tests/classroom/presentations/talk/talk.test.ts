// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { TALK } from '../../../../../classroom/presentations/1.0/talk/talk.ts'

describe('the 1.0 talk', () => {
  it('plays the slides the team selected, in order, each with its speaker', () => {
    expect(TALK.slides.map(({ slide, speaker }) => [slide.name, speaker])).toStrictEqual([
      ['Opening', 'kaylee'],
      ['Who Reads Maine’s Tide', 'kaylee'],
      ['One Number, Read Two Ways', 'kaylee'],
      ['What Others Measured', 'emma'],
      ['Where SWOT Sees Maine', 'emma'],
      ['From a Pass to One Height', 'james'],
      ['What the Data Told Us', 'james'],
      ['Accuracy, Then Elevation', 'emma'],
      ['Closing', 'james']
    ])
  })

  it('carries one transition into each slide after the first, each with a voice the talk declares', () => {
    expect(TALK.gaps).toHaveLength(TALK.slides.length - 1)
    for (const gap of TALK.gaps) expect(Object.keys(TALK.sounds.transitions)).toContain(gap.cue)
    expect(Object.keys(TALK.sounds.cues).toSorted())
      .toStrictEqual([TALK.closing.voice, TALK.opening.voice].toSorted())
  })

  it('names every beat of every slide', () => {
    expect(TALK.slides.map(({ slide }) => slide.beats.length)).toStrictEqual([3, 4, 7, 5, 4, 6, 6, 6, 2])
    expect(TALK.slides.flatMap(({ slide }) => slide.beats).every(beat => beat.length > 0)).toBe(true)
  })
})
