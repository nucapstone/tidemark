// @vitest-environment happy-dom
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'

import { player } from './player.ts'

describe('changes to the audio element during playback', () => {
  it('ignores an interrupted play request and a late failure from a replaced player', async () => {
    const { element, pause, play, playback } = await player()
    play.mockRejectedValueOnce(new DOMException('Playback interrupted', 'AbortError'))
    playback.togglePlay()
    await nextTick()
    expect(playback.error.value).toBe('')

    const pending = Promise.withResolvers<void>()
    play.mockReturnValueOnce(pending.promise)
    playback.togglePlay()
    const replacement = document.createElement('audio')
    const stop = vi.spyOn(replacement, 'pause')
    element.value = replacement
    pending.reject(new Error('Previous recording failed'))
    await nextTick()
    expect(playback.error.value).toBe('')
    expect(pause).not.toHaveBeenCalled()
    expect(stop).not.toHaveBeenCalled()
  })

  it('reads the native clock between events and stops scheduling frames when the element leaves', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const { audio, element, playback } = await player()
    const frames = vi.spyOn(window, 'requestAnimationFrame')
    Object.defineProperty(audio, 'paused', { value: false })
    audio.dispatchEvent(new Event('playing'))
    audio.currentTime = 15
    vi.advanceTimersToNextFrame()
    expect(playback.time.value).toBe(15)
    element.value = undefined
    audio.currentTime = 16
    vi.advanceTimersToNextFrame()
    expect(playback.time.value).toBe(15)
    expect(frames).toHaveBeenCalledTimes(2)
  })
})

describe('native media synchronization', () => {
  it('writes currentTime once on seek without queuing a second reactive seek', async () => {
    const { audio, playback } = await player()
    let time = 0
    const writes: number[] = []
    Object.defineProperty(audio, 'currentTime', {
      configurable: true,
      get: () => time,
      set: (seconds: number) => {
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
    let ended = false
    Object.defineProperties(audio, {
      ended: { configurable: true, get: () => ended },
      paused: { configurable: true, get: () => paused }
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

describe('the first press of Play', () => {
  it.each([
    { from: 0.55, hash: '', reader: 'picked no moment' },
    { from: 0, hash: '#t=0', reader: 'opened the address at zero' },
    { from: 420, hash: '#t=420', reader: 'opened a shared moment' }
  ])('starts at $from seconds for a reader who $reader', async ({ from, hash }) => {
    const { audio, play, playback } = await player(hash)
    audio.dispatchEvent(new Event('loadedmetadata'))
    playback.togglePlay()
    expect(play).toHaveBeenCalledOnce()
    expect(audio.currentTime).toBe(from)
  })

  it('starts at 0 seconds for a reader who scrubbed back to zero', async () => {
    const { audio, play, playback } = await player()
    audio.dispatchEvent(new Event('loadedmetadata'))
    playback.seek(0)
    playback.togglePlay()
    expect(play).toHaveBeenCalledOnce()
    expect(audio.currentTime).toBe(0)
  })

  it('rests on the first sound while the page still shows the start', async () => {
    const { audio, playback } = await player('')
    audio.dispatchEvent(new Event('loadedmetadata'))
    audio.dispatchEvent(new Event('seeking'))
    expect([audio.currentTime, playback.time.value]).toStrictEqual([0.55, 0])
  })
})

describe('loading and waiting', () => {
  it('buffers the recording only once the page has loaded', async () => {
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive')
    const buffered = vi.spyOn(HTMLMediaElement.prototype, 'preload', 'set')
    await player()
    expect(buffered).not.toHaveBeenCalled()
    state.mockReturnValue('complete')
    window.dispatchEvent(new Event('load'))
    expect(buffered).toHaveBeenCalledExactlyOnceWith('auto')
  })

  it('waits from a press until sound moves, and again through a stall until a pause', async () => {
    const { audio, playback } = await player()
    let paused = true
    Object.defineProperty(audio, 'paused', { configurable: true, get: () => paused })
    const after = (event: string): boolean => {
      audio.dispatchEvent(new Event(event))
      return playback.waiting.value
    }
    playback.togglePlay()
    expect(playback.waiting.value).toBe(true)
    paused = false
    expect(['play', 'pause', 'playing', 'waiting'].map(after)).toStrictEqual([true, true, false, true])
    playback.playSlide(1)
    paused = true
    expect(after('pause')).toBe(false)
    expect(after('waiting')).toBe(false)
  })

  it('stops waiting when the browser refuses to play', async () => {
    const { play, playback } = await player()
    play.mockRejectedValue(new DOMException('refused', 'NotAllowedError'))
    playback.togglePlay()
    await vi.waitFor(() => {
      expect(playback.error.value).not.toBe('')
    })
    expect(playback.waiting.value).toBe(false)
  })
})
