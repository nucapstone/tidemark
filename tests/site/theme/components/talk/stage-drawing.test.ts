// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { RECORDING }                    from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { stopAt }                       from '../../../../../docs/.vitepress/lib/shared/talk/recording.ts'
import { stage }                        from '../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { localTime }                    from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { SLIDES }                       from '../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { broken, framed, staging, test } from '../../../common/presentations/stage.ts'

/**
 * Places the figure at a moment in the audio master, with the same geometry
 * the step-through’s tests give the stage.
 */
function player() {
  staging()
  const host = framed()
  const view = stage(host)
  onTestFinished(() => { view.dispose() })
  return {
    host,

    seek(seconds: number) {
      view.place(stopAt(RECORDING.slides, seconds), seconds, false, false)
      return host.querySelector<SVGSVGElement>('svg.tk-slide')!
    }
  }
}

describe('seeking across beats', () => {
  test('clears the Maine ground track on rewind and redraws it on the next pass', () => {
    const { seek } = player()
    const beats    = RECORDING.slides[3]!
    const maine    = beats[4]! + 5
    const globe    = seek(maine)
    const trail    = globe.querySelector('.tk-track')!
    const path     = trail.getAttribute('d')
    expect(path).toContain('L')
    seek(beats[1]! - 0.1)
    expect(trail.getAttribute('d')).toBe('M0 0')
    expect(globe.querySelector('.tk-orbit-front')!.getAttribute('d')).toContain('L')
    seek(maine)
    expect(trail.getAttribute('d')).toBe(path)
  })

  test('opens each beat at the corresponding moment of the original take, in either direction', () => {
    const times = RECORDING.slides.flat()
    for (const seconds of [...times, ...times.toReversed()]) {
      const stop   = stopAt(RECORDING.slides, seconds)
      const source = SLIDES[stop.slide]!.recording
      expect(localTime(stop, seconds)).toBeCloseTo(source.starts[stop.beat]!, 5)
      const ends = [...source.starts.slice(1), source.total]
      expect(localTime(stop)).toBeCloseTo(ends[stop.beat]!, 5)
    }
  })
})

describe('the recorded figures', () => {
  test('keeps slide 11’s moving point finite when a seek rewinds past its entrance', () => {
    const { seek } = player()
    const start    = RECORDING.slides[10]![0]!
    expect(broken(seek(RECORDING.slides[10]!.at(-1)!))).toStrictEqual([])
    expect(broken(seek(start))).toStrictEqual([])
  })

  test('restores the frame on a backward seek within the same beat', () => {
    const { seek } = player()
    const [start]  = RECORDING.slides[11]!
    const first    = seek(start! + 4).innerHTML
    expect(seek(start! + 8).innerHTML).not.toBe(first)
    expect(seek(start! + 4).innerHTML).toBe(first)
  })

  test('a seek from the outro into the last incoming transition replaces both layers, in either direction', () => {
    const { host, seek } = player()
    const closing        = RECORDING.slides.at(-1)![0]!
    seek(RECORDING.duration - 1)
    expect(host.querySelector('[data-cue="closing"]')).not.toBeNull()
    seek(closing + 1)
    expect(host.querySelector('[data-cue="closing"]')).toBeNull()
    expect(host.querySelectorAll('.tk-veil')).toHaveLength(1)
    seek(RECORDING.duration - 1)
    expect(host.querySelectorAll('.tk-veil')).toHaveLength(0)
    expect(host.querySelectorAll('.tk-layer')).toHaveLength(1)
  })
})

describe('the recorded cues', () => {
  test('draws the opening cue while playing slide 1 and clears it once past its duration', () => {
    staging()
    const host = framed()
    const view = stage(host)
    onTestFinished(() => { view.dispose() })
    view.place({ beat: 0, slide: 0 }, 0, false, false)
    const initial = host.querySelector('svg.tk-slide')!.childElementCount
    view.place({ beat: 0, slide: 0 }, 1.2, false, true)
    expect(host.querySelector('svg.tk-slide')!.childElementCount).toBe(initial + 1)
    view.place({ beat: 0, slide: 0 }, 6, false, true)
    expect(host.querySelector('svg.tk-slide')!.childElementCount).toBe(initial)
  })
})
