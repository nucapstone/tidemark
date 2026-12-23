import { describe, expect, it } from 'vitest'

import { RECORDING } from '../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import * as recording from '../../../../docs/.vitepress/lib/shared/talk/recording.ts'

const STARTS = [0, 30.8, 79.4, 108.85, 147.2, 199.17, 237.5, 282.75, 328.16, 381.94, 436.21, 491.31, 559.32]
const BEATS = [3, 4, 5, 5, 4, 4, 5, 4, 5, 6, 5, 4, 3]

describe('the 2.0 recording', () => {
  it('times the thirteen chapters and all their beats within the edited master', () => {
    expect(RECORDING.talk).toBe('2.0')
    expect(RECORDING.duration).toBeCloseTo(599.65, 1)
    expect(RECORDING.slides.map(([at]) => at)).toStrictEqual(STARTS)
    expect(recording.problems(RECORDING, BEATS)).toStrictEqual([])
  })

  it('switches to each new chapter exactly at its first beat', () => {
    STARTS.forEach((seconds, slide) => {
      expect(recording.stopAt(RECORDING.slides, seconds)).toStrictEqual({ beat: 0, slide })
    })
    STARTS.slice(1).forEach((seconds, slide) => {
      const previous = { beat: BEATS[slide]! - 1, slide }
      expect(recording.stopAt(RECORDING.slides, seconds - 0.001)).toStrictEqual(previous)
    })
  })

  it('states a loudness for every voice', () => {
    expect(RECORDING.loudness).toHaveLength(RECORDING.voices!.length)
  })

  it('ends the caption and spoken line when each voice falls silent', () => {
    const { lines, voices } = RECORDING
    const captions = recording.captions(RECORDING)
    expect(voices).toHaveLength(13)
    expect(captions.every(({ at, end }) => end > at)).toBe(true)
    for (const [, end] of voices!) {
      const last = recording.lineAt(lines, end! - 0.001, voices)
      expect(captions[last]?.end).toBe(end)
      expect(recording.lineAt(lines, end!, voices)).toBe(-1)
    }
    expect(captions.at(-1)?.end).toBe(591.35)
  })

  it.each([2, 31, 559.32, 598])('leaves no line highlighted at %f in the quiet gaps', seconds => {
    expect(recording.lineAt(RECORDING.lines, seconds, RECORDING.voices)).toBe(-1)
  })
})

const SLIDES = [
  [0, 2, 4],
  [6, 8]
]
const MADE = {
  duration: 10,
  file: 'x.webm',
  lines: [
    { at: 0, words: 'One <b> & two' },
    { at: 5.25, words: 'Three' }
  ],
  release: '1.0.0',
  sha256: '0'.repeat(64),
  slides: SLIDES,
  talk: '1.0'
}

describe("the recording's moments", () => {
  it.each([
    [0, 0, 0],
    [3.9, 0, 1],
    [4, 0, 2],
    [5.99, 0, 2],
    [6, 1, 0],
    [9, 1, 1]
  ])("stands at slide %#'s place for %f seconds", (seconds, slide, beat) => {
    expect(recording.stopAt(SLIDES, seconds)).toStrictEqual({ beat, slide })
  })

  it('holds the first stop before the talk begins', () => {
    expect(recording.stopAt([[1, 2]], 0.5)).toStrictEqual({ beat: 0, slide: 0 })
  })

  it.each([
    [0.5, -1],
    [1, 0],
    [2.9, 0],
    [3, 1],
    [99, 1]
  ])('puts second %f on line %i', (seconds, index) => {
    expect(
      recording.lineAt(
        [
          { at: 1, words: 'a' },
          { at: 3, words: 'b' }
        ],
        seconds
      )
    ).toBe(index)
  })
})

describe('the address of a moment', () => {
  it('preserves milliseconds in a shared moment', () => {
    expect(recording.addressOf(83.54)).toBe('#t=83.54')
    expect(recording.addressOf(6)).toBe('#t=6')
    expect(recording.addressOf(83.5427)).toBe('#t=83.543')
  })

  it.each([108.85, 381.94])('opens a shared chapter exactly at %f', seconds => {
    expect(recording.heldIn(recording.addressOf(seconds))).toBe(seconds)
  })

  it.each([
    ['#t=83.5', 83.5],
    ['#t=6', 6],
    ['#t=', undefined],
    ['#t=-1', undefined],
    ['#other', undefined]
  ])('reads %s as %s', (hash, seconds) => {
    expect(recording.heldIn(hash)).toBe(seconds)
  })
})

describe('the WebVTT tracks', () => {
  it('stamps hours, minutes, seconds, and milliseconds', () => {
    expect(recording.stamp(3723.0045)).toBe('01:02:03.005')
    expect(recording.stamp(0)).toBe('00:00:00.000')
  })

  it('sets a chapter for each slide from its moment to the next, titled by the talk', () => {
    expect(recording.chapters(MADE, ['One', 'Two'])).toStrictEqual([
      { at: 0, end: 6, text: 'One' },
      { at: 6, end: 10, text: 'Two' }
    ])
    expect(recording.chapters(MADE, [])[1]!.text).toBe('Slide 2')
  })

  it('sets a caption for each line of the transcript to the next line, the last to the end', () => {
    expect(recording.captions(MADE).map(({ at, end }) => [at, end])).toStrictEqual([
      [0, 5.25],
      [5.25, 10]
    ])
  })

  it('writes the file with its cues numbered and their text escaped onto one line', () => {
    expect(recording.track(recording.captions(MADE))).toBe(
      'WEBVTT\n\n1\n00:00:00.000 --> 00:00:05.250\nOne &lt;b&gt; &amp; two\n\n2\n00:00:05.250 --> 00:00:10.000\nThree\n'
    )
  })
})

describe('the inputs against their talk', () => {
  it('finds nothing wrong where the moments and lines run in order inside the recording', () => {
    expect(recording.problems(MADE, [3, 2])).toStrictEqual([])
  })

  it('reports a missing voice and one that starts after the second beat', () => {
    expect(recording.problems({ ...MADE, voices: [[3, 5]] }, [3, 2])).toStrictEqual([
      'each chapter needs one voice interval',
      'slide 1 has a voice outside its first or last beat'
    ])
  })

  it('names each way the inputs disagree with the talk', () => {
    const wrong = {
      ...MADE,
      lines: [
        { at: 6, words: '' },
        { at: 5, words: 'x' }
      ],
      slides: [
        [0, 2],
        [2, 12]
      ]
    }
    expect(recording.problems(wrong, [3, 2, 1])).toStrictEqual([
      '2 slides are timed where the talk holds 3',
      'slide 1 times 2 beats where it holds 3',
      'a moment lies outside the recording',
      'the slides and beats do not begin in order',
      'the transcript does not run in order',
      'a transcript line has no words'
    ])
  })
})
