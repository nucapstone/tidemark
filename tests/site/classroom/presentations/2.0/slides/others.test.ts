// @vitest-environment happy-dom
import { beforeAll, describe, expect, onTestFinished } from 'vitest'

import { RECORDING } from '../../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { TALK } from '../../../../../../docs/classroom/presentations/2.0/slides/studies.ts'
import { stage } from '../../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { positionAtTime } from '../../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { everyDrawing, framed, staging, test } from '../../../../common/presentations/stage.ts'

beforeAll(everyDrawing)

/**
 * What `read` finds on slide 4 at each of `seconds` of the recorded talk, as
 * the player places the slide while a reader listens.
 */
function heard<Found>(read: (slide: Element) => Found, seconds: readonly number[]): Found[] {
  staging()
  const host = framed()
  const player = stage(host)
  onTestFinished(() => {
    player.dispose()
  })
  return seconds.map(second => {
    player.place(positionAtTime(second).stop, second, false, true)
    return read(host.querySelector('.tk-others')!)
  })
}

/**
 * The land the slide's globe draws at each of `seconds`.
 */
const lands = (seconds: readonly number[]): string[] =>
  heard(slide => slide.querySelector('.tk-land')!.getAttribute('d')!, seconds)

describe('slide 4 on the recorded talk', () => {
  test('holds the opened globe, SWOT still on its orbit, until 114.35 seconds', () => {
    const [opened, held, moved] = heard(
      slide => slide.querySelector('.craft')!.getAttribute('transform')!,
      [113, 114.34, 114.5]
    )
    expect([held === opened, moved === opened]).toStrictEqual([true, false])
  })

  test('keeps the look the change carries the globe in with until 114.35 seconds', () => {
    const carried = heard(slide => slide.querySelector('.tk-carried') !== null, [112.6, 114.34, 114.36])
    expect(carried).toStrictEqual([true, true, false])
  })

  test('writes the globe it holds once, then again once it moves', () => {
    const radii = heard(
      slide => {
        const sea = slide.querySelector('.tk-globe-sea')!
        const radius = sea.getAttribute('r')
        sea.setAttribute('r', '0')
        return radius === '0'
      },
      [112.6, 114.34, 114.5]
    )
    expect(radii).toStrictEqual([false, true, false])
  })

  test('places its clock on the recording, from its voice to the change that follows', () => {
    const voice = RECORDING.voices![3]!
    const from = voice[0]!
    const until = voice[1]!
    const marks = [from, ...RECORDING.slides[3]!.slice(1), until, RECORDING.slides[4]![0]!]
    expect(TALK.pace.map(second => (from + second).toFixed(2))).toStrictEqual(marks.map(second => second.toFixed(2)))
  })

  test('flies SWOT on after its voice ends, until the change into the next slide', () => {
    const [ended, later] = heard(slide => slide.querySelector('.craft')!.getAttribute('transform')!, [146.3, 146.95])
    expect(later).not.toBe(ended)
  })

  test.for([
    { named: 116.12, opens: 115.52, study: 'Hay' },
    { named: 126.05, opens: 125.65, study: 'Fan' },
    { named: 135.31, opens: 135.02, study: 'Ray' },
    { named: 141.07, opens: 140.97, study: 'our' }
  ])('opens the turn to $study study before its name is spoken', ({ named, opens }) => {
    const [before, opening, turning] = lands([opens - 0.2, opens - 0.05, named])
    expect([opening === before, turning === opening]).toStrictEqual([true, false])
  })
})
