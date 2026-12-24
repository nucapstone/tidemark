// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { RECORDING } from '../../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { heading } from '../../../../../../docs/classroom/presentations/stage/type.ts'
import { after } from '../../../../common/harness/mounting.ts'
import { broken, staged, staging, test } from '../../../../common/presentations/stage.ts'

describe('each slide of the 2.0 talk', () => {
  test.for(SLIDES.map((chapter, index) => ({ chapter, index, name: chapter.slide.name })))(
    'draws every beat of $name through its take with every number a number',
    async ({ chapter }) => {
      staging()
      const host = Object.assign(document.createElement('div'), { className: 'tk-layer' })
      document.body.append(host)
      const { recording, slide } = chapter
      const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - recording.starts[beat]!)
      const scene = new Scene(host, slide, { elapsed })
      onTestFinished(() => {
        scene.dispose()
      })
      const odd: string[] = []
      const ends = [...recording.starts.slice(1), recording.total]
      recording.starts.forEach((start, beat) => {
        const end = ends[beat]!
        scene.go(beat, beat === 0, start * 1000)
        for (const share of [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
          scene.frame((start + share * (end - start)) * 1000)
          odd.push(...broken(scene.svg))
        }
      })
      const live = staged(slide)
      live.go(0)
      await after(1000)
      odd.push(...broken(live.svg))
      expect(odd).toStrictEqual([])
    }
  )
})

test('stops slide 10’s clock where the change into slide 11 begins', () => {
  expect(SLIDES[9]!.recording.total).toBeCloseTo(RECORDING.slides[10]![0]! - RECORDING.voices![9]![0]!, 2)
})

describe('the head of each slide of the 2.0 talk', () => {
  test.for(SLIDES.map(({ slide }) => ({ name: slide.name, slide })))(
    'sets the kicker and the folio of $name on 88 and its title on 158',
    ({ slide }) => {
      staging()
      const host = document.createElement('div')
      document.body.append(host)
      const scene = new Scene(
        host,
        {
          ...slide,
          draw: sc => {
            heading(sc, 'KICKER', 'Title')
          }
        },
        { folio: 1 }
      )
      onTestFinished(() => {
        scene.dispose()
      })
      expect(
        [...scene.svg.querySelectorAll('text')].map(text => [text.textContent, text.getAttribute('y')])
      ).toStrictEqual([
        ['KICKER', '88'],
        ['Title', '158'],
        ['01', '88']
      ])
    }
  )

  test('sets the closing slide’s own kicker and page number on 88', () => {
    staging()
    const scene = staged(SLIDES.at(-1)!.slide)
    const marks = [...scene.svg.querySelectorAll('text')].filter(text => ['CLOSING', '13'].includes(text.textContent))
    expect(marks.map(text => [text.textContent, text.getAttribute('y')])).toStrictEqual([
      ['CLOSING', '88'],
      ['13', '88']
    ])
  })
})
