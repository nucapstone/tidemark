// @vitest-environment happy-dom
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { effectScope, nextTick, shallowRef }        from 'vue'

import { RECORDING }   from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { usePlayback } from '../../../../../docs/.vitepress/theme/components/talk/playback.ts'

/**
 * An audio element with a clock the test advances between media events.
 */
async function player(hash = '') {
  history.replaceState(null, '', '/background/talk' + hash)
  const audio = document.createElement('audio')
  Object.defineProperty(audio, 'currentTime', { configurable: true, value: 0, writable: true })
  const play  = vi.spyOn(audio, 'play').mockResolvedValue()
  const pause = vi.spyOn(audio, 'pause').mockImplementation(() => {})
  const scope = effectScope()
  onTestFinished(() => {
    scope.stop()
    history.replaceState(null, '', '/')
  })
  const playback = scope.run(() => usePlayback(shallowRef(audio)))!
  await nextTick()
  return { audio, pause, play, playback }
}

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
      ended  : { configurable: true, value: true },
      paused : { configurable: true, value: false }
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
    onTestFinished(() => { vi.useRealTimers() })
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

describe('native media synchronization', () => {
  it('writes currentTime once on seek without queuing a second reactive seek', async () => {
    const { audio, playback } = await player()
    let time = 0
    const writes: number[] = []
    Object.defineProperty(audio, 'currentTime', {
      configurable : true,
      get          : () => time,
      set          : (seconds: number) => {
        time = seconds
        writes.push(seconds)
      }
    })
    playback.playSlide(1)
    await nextTick()
    expect(writes).toStrictEqual([30.8])
  })

  it('reads playing state from the element across late play events, buffering, and end', async () => {
    const { audio, playback } = await player()
    let paused = true
    let ended  = false
    Object.defineProperties(audio, {
      ended  : { configurable: true, get: () => ended },
      paused : { configurable: true, get: () => paused }
    })
    playback.step(1)
    audio.dispatchEvent(new Event('play'))
    expect([playback.playing.value, playback.stepped.value]).toStrictEqual([false, true])
    paused = false
    audio.dispatchEvent(new Event('play'))
    await nextTick()
    expect([playback.playing.value, playback.stepped.value]).toStrictEqual([true, false])
    audio.dispatchEvent(new Event('waiting'))
    expect(playback.playing.value).toBe(true)
    audio.dispatchEvent(new Event('pause'))
    expect(playback.playing.value).toBe(true)
    ended = true
    audio.dispatchEvent(new Event('ended'))
    expect(playback.playing.value).toBe(false)
  })
})
