// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { stage } from '../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { SLIDES } from '../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { everyDrawing, framed, staging, test } from '../../../common/presentations/stage.ts'
import { player } from './player.ts'

beforeAll(everyDrawing)

describe('the recording’s playhead', () => {
  it('opens at the chapter pressed before metadata arrives, ahead of the original shared time', async () => {
    const { audio, playback } = await player('#t=559.32')
    playback.seek(79.4)
    await nextTick()
    audio.dispatchEvent(new Event('loadedmetadata'))
    expect([audio.currentTime, location.hash]).toStrictEqual([79.4, '#t=79.4'])
  })

  it('commits a scrub once even across native pause and seek completions', async () => {
    const { audio, playback } = await player()
    const writes = vi.spyOn(history, 'replaceState')
    for (let i = 1; i <= 120; i++) {
      playback.previewSeek(i)
      audio.dispatchEvent(new Event('seeked'))
    }
    audio.dispatchEvent(new Event('pause'))
    expect(writes).not.toHaveBeenCalled()
    playback.seek(121.25)
    audio.dispatchEvent(new Event('seeked'))
    expect(location.hash).toBe('#t=121.25')
    expect(writes).toHaveBeenCalledOnce()
  })

  it('replays the same moment between clock updates and writes even a seek to zero', async () => {
    const { audio, playback } = await player()
    playback.seek(0)
    expect(location.hash).toBe('#t=0')
    audio.currentTime = 79.4
    audio.dispatchEvent(new Event('timeupdate'))
    await nextTick()
    audio.currentTime = 79.57
    playback.seek(79.4)
    await nextTick()
    expect(audio.currentTime).toBe(79.4)
  })
})

describe('one slide at a time', () => {
  it('plays the slide stepped to, stopping before the following transition', async () => {
    const { audio, pause, play, playback } = await player()
    playback.step(RECORDING.slides[0]!.length)
    playback.playSlide()
    await nextTick()
    expect(play).toHaveBeenCalledOnce()
    expect([audio.currentTime, playback.single.value]).toStrictEqual([30.8, true])
    audio.dispatchEvent(new Event('seeking'))
    audio.currentTime = 79.1
    audio.dispatchEvent(new Event('timeupdate'))
    await nextTick()
    expect(pause).toHaveBeenCalledOnce()
    expect([audio.currentTime, location.hash, playback.single.value]).toStrictEqual([79.02, '#t=79.02', false])
  })

  it('keeps the limit on a scrub inside the slide and releases it on leaving', async () => {
    const { audio, pause, playback } = await player()
    playback.playSlide()
    audio.currentTime = 13
    audio.dispatchEvent(new Event('seeking'))
    expect(playback.single.value).toBe(true)
    audio.currentTime = 108
    audio.dispatchEvent(new Event('seeking'))
    audio.dispatchEvent(new Event('timeupdate'))
    expect(playback.single.value).toBe(false)
    expect(pause).not.toHaveBeenCalled()
  })
})

describe('returning to the full recording', () => {
  it('returns to continuous play after a native pause', async () => {
    const { audio, playback } = await player()
    playback.playSlide()
    audio.dispatchEvent(new Event('pause'))
    expect(playback.single.value).toBe(false)
  })

  it('leaves the closing animation running until the end', async () => {
    const { audio, pause, playback } = await player()
    playback.seek(559.32)
    playback.playSlide()
    await nextTick()
    audio.currentTime = 598
    audio.dispatchEvent(new Event('timeupdate'))
    expect(pause).not.toHaveBeenCalled()
    Object.defineProperties(audio, {
      ended: { configurable: true, value: true },
      paused: { configurable: true, value: false }
    })
    audio.dispatchEvent(new Event('ended'))
    expect(playback.single.value).toBe(false)
  })

  it('clears the slide limit when the browser refuses playback', async () => {
    const { play, playback } = await player()
    play.mockRejectedValueOnce(new Error('No recording'))
    playback.playSlide()
    await nextTick()
    expect(playback.single.value).toBe(false)
  })
})

describe('starting full playback', () => {
  it('plays from a stepped beat and restarts from zero at the end of the recording', async () => {
    const { audio, play, playback } = await player()
    playback.step(1)
    playback.togglePlay()
    expect(audio.currentTime).toBe(RECORDING.slides[0]![1])
    expect(playback.stepped.value).toBe(false)
    playback.seek(RECORDING.duration)
    playback.togglePlay()
    expect(audio.currentTime).toBe(0)
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('waits for an audio element and opens the shared time if its metadata is already loaded', async () => {
    const { audio, element, play, playback } = await player()
    element.value = undefined
    await nextTick()
    playback.seek(12)
    playback.playSlide()
    playback.togglePlay()
    playback.toggleMute()
    expect(play).not.toHaveBeenCalled()
    expect(playback.single.value).toBe(false)
    expect(playback.muted.value).toBe(false)
    expect(audio.currentTime).toBe(0)
    Object.defineProperty(audio, 'readyState', { value: 1 })
    element.value = audio
    await nextTick()
    expect(audio.currentTime).toBe(12)
  })
})

describe('playback between native events', () => {
  it('plays the shared slide immediately after metadata and before a clock update', async () => {
    const { audio, playback } = await player('#t=584.89')
    audio.dispatchEvent(new Event('loadedmetadata'))
    expect(playback.shown.value).toStrictEqual({ beat: 1, slide: 12 })
    playback.playSlide()
    expect(audio.currentTime).toBe(559.32)
  })

  it('moves the actual playhead before starting sound on a slide stepped to', async () => {
    const { audio, play, playback } = await player()
    let heard = 0
    play.mockImplementation(() => {
      heard = audio.currentTime
      return Promise.resolve()
    })
    playback.step(3)
    playback.playSlide()
    expect(heard).toBe(30.8)
  })

  it('keeps the new slide limit when a pause arrives late', async () => {
    const { audio, playback } = await player()
    playback.playSlide()
    Object.defineProperty(audio, 'paused', { value: false })
    audio.dispatchEvent(new Event('pause'))
    expect(playback.single.value).toBe(true)
  })

  it('stops at double speed before the next clock update reaches another chapter', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const { audio, pause, playback } = await player()
    Object.defineProperty(audio, 'paused', { value: false })
    playback.seek(79.4)
    playback.playSlide()
    await nextTick()
    audio.currentTime = 108.53
    audio.playbackRate = 2
    audio.dispatchEvent(new Event('timeupdate'))
    audio.currentTime = 108.55
    vi.advanceTimersByTime(12)
    expect(pause).toHaveBeenCalledOnce()
    expect(audio.currentTime).toBe(108.54)
  })
})

describe('a beat step on the player', () => {
  // The second beat of the second slide, which is given a part that arrives on it.
  const STOP = { beat: 1, slide: 1 }
  const starts = RECORDING.slides[STOP.slide]![STOP.beat]!

  it('stands on the beat as drawn until play starts it from its opening', async () => {
    const { audio, playback } = await player()
    playback.go(STOP)
    audio.dispatchEvent(new Event('seeking'))
    expect([audio.currentTime, playback.stepped.value, playback.shown.value]).toStrictEqual([starts, true, STOP])
    playback.togglePlay()
    expect([audio.currentTime, playback.stepped.value]).toStrictEqual([starts, false])
  })

  it('gives the figure back to the recording on a seek made elsewhere', async () => {
    const { audio, playback } = await player()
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
