// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'
import { effectScope, shallowRef } from 'vue'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { usePlayback } from '../../../../../docs/.vitepress/theme/components/talk/playback.ts'
import { stage } from '../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { SLIDES } from '../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { framed, staging, test } from '../../../common/presentations/stage.ts'

// The second beat of the second slide, which is given a part that arrives on it.
const STOP = { beat: 1, slide: 1 }
const starts = RECORDING.slides[STOP.slide]![STOP.beat]!

/**
 * The player's controls over an audio element whose clock the test sets.
 */
function player() {
  const audio = document.createElement('audio')
  Object.defineProperty(audio, 'currentTime', { configurable: true, value: 0, writable: true })
  vi.spyOn(audio, 'play').mockResolvedValue()
  vi.spyOn(audio, 'pause').mockImplementation(() => {})
  const scope = effectScope()
  onTestFinished(() => {
    scope.stop()
    history.replaceState(null, '', '/')
  })
  return { audio, playback: scope.run(() => usePlayback(shallowRef(audio)))! }
}

describe('a beat step on the player', () => {
  test('stands on the beat as drawn until play starts it from its opening', () => {
    const { audio, playback } = player()
    playback.go(STOP)
    audio.dispatchEvent(new Event('seeking'))
    expect([audio.currentTime, playback.stepped.value, playback.shown.value]).toStrictEqual([starts, true, STOP])
    playback.togglePlay()
    expect([audio.currentTime, playback.stepped.value]).toStrictEqual([starts, false])
  })

  test('gives the figure back to the recording on a seek made elsewhere', () => {
    const { audio, playback } = player()
    playback.go(STOP)
    audio.currentTime = starts + 1
    audio.dispatchEvent(new Event('seeking'))
    expect(playback.stepped.value).toBe(false)
  })

  test('draws the beat whole, then eases its parts in again as the recording plays it', () => {
    staging()
    const drawn = SLIDES[STOP.slide]!.slide.draw
    vi.spyOn(SLIDES[STOP.slide]!.slide, 'draw').mockImplementation(sc => {
      drawn(sc)
      sc.at(STOP.beat, sc.g({ id: 'arriving' }))
    })
    const still = vi.fn<() => void>()
    const easing = { cancel: still, currentTime: 0, pause: still, transitionProperty: 'opacity' }
    vi.spyOn(Element.prototype, 'getAnimations').mockReturnValue([easing as unknown as Animation])
    const host = framed()
    const view = stage(host)
    onTestFinished(() => {
      view.dispose()
    })
    const on = () => host.querySelector('#arriving')!.classList.contains('on')

    view.place(STOP, starts, true, false)
    const stepped = on()
    view.place(STOP, starts, false, true)
    const pressed = on()
    view.place(STOP, starts + 0.25, false, true)

    expect([stepped, pressed, on(), Math.round(easing.currentTime)]).toStrictEqual([true, false, true, 250])
  })
})
