// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { stopAt } from '../../../../../docs/.vitepress/lib/shared/talk/recording.ts'
import { firstBeatAt } from '../../../../../docs/.vitepress/theme/components/talk/layers.ts'
import { stage } from '../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { SLIDES } from '../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { GAPS } from '../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import { framed, staging, test } from '../../../common/presentations/stage.ts'

/** The parts a transition lands on each slide, by the slide's index. */
const CARRIED = [
  { count: 3, name: 'slide 5’s ruled lines', parts: 'path.tk-fb-rule-book', slide: 4 },
  { count: 13, name: 'slide 9’s marks', parts: 'g:has(> g > .tk-tg-touch)[transform^="translate(0 "]', slide: 8 },
  { count: 1, name: 'slide 11’s striped bar', parts: 'g:has(> rect[height="270"])', slide: 10 },
  { count: 1, name: 'slide 12’s bar', parts: 'g[transform*="scale("]:has(> path[fill^="url(#mixed"])', slide: 11 }
]

/** How the chart stands its thirteen marks and each drawing its bar or rules once at rest. */
const RESTING = {
  4: { dashes: '1.0000 2', opacity: '1', transform: null },
  8: { dashes: '', opacity: '1.0', transform: 'translate(0 0.0)' },
  10: { dashes: '', opacity: '1.00', transform: 'translate(0.0 0.0) scale(1.000 1.000)' },
  11: { dashes: '', opacity: '1.00', transform: expect.stringMatching(/scale\(1\.000 1\.000\)/u) }
} as const

describe('the parts a transition lands', () => {
  test.for(CARRIED)('stand whole from its last frame: $name', ({ count, parts, slide }) => {
    staging()
    const host = framed()
    const view = stage(host)
    onTestFinished(() => {
      view.dispose()
    })
    const drawn = (seconds: number) => {
      view.place(stopAt(RECORDING.slides, seconds), seconds, false, true)
      // A transition under way also draws the slide before, so the slide is found by name.
      const carried = [...host.querySelector(`svg[aria-label="${SLIDES[slide]!.slide.name}"]`)!.querySelectorAll(parts)]
      return carried
        .filter(part => Number(part.getAttribute('opacity')) > 0)
        .map(part => ({
          dashes: (part as SVGElement).style.strokeDasharray,
          opacity: part.getAttribute('opacity'),
          transform: part.getAttribute('transform')
        }))
    }
    const ends = RECORDING.slides[slide]![0]! + GAPS[slide - 1]!.duration / 1000
    const rest = RESTING[slide as keyof typeof RESTING]
    const whole = Array.from({ length: count }, () => rest)

    expect(drawn(ends - 0.05)).toStrictEqual([])
    expect(drawn(ends + 0.001)).toStrictEqual(whole)
    expect(drawn(firstBeatAt(slide) + 0.001)).toStrictEqual(whole)
    expect(drawn(ends - 0.05)).toStrictEqual([])
  })

  test('draw slide 5’s ruled lines in again once the change lifts off them', () => {
    staging()
    const host = framed()
    const view = stage(host)
    onTestFinished(() => {
      view.dispose()
    })
    const top = (seconds: number) => {
      view.place(stopAt(RECORDING.slides, seconds), seconds, false, true)
      return Number(host.querySelector<SVGElement>('path.tk-fb-rule-book')!.style.strokeDasharray.split(' ')[0])
    }
    const ends = RECORDING.slides[4]![0]! + GAPS[3]!.duration / 1000

    expect(top(ends + 0.58)).toBe(1)
    expect(top(ends + 0.8)).toBeCloseTo(0.852, 2)
  })
})
