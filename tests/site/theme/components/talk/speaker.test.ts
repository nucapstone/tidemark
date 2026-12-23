// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'

import { loudness, recordedVoice } from '../../../../../docs/.vitepress/theme/components/talk/recorded-voice.ts'
import { speaker } from '../../../../../docs/.vitepress/theme/components/talk/speaker.ts'
import { Corner } from '../../../../../docs/classroom/presentations/corner/corner.ts'
import { holding } from '../../../common/harness/mounting.ts'
import { hearing } from '../../../common/presentations/audio.ts'
import { BLUE, framed, staging, test } from '../../../common/presentations/stage.ts'

/**
 * The badge on the page with a copy of the recording's sound.
 */
function speaking() {
  staging()
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ stroke: BLUE } as CSSStyleDeclaration)
  const host = framed()
  const badge = speaker(host)
  const sound = hearing()
  const stream = vi.fn<() => MediaStream>(() => sound.stream as unknown as MediaStream)
  const player = Object.assign(document.createElement('audio'), { captureStream: stream })
  onTestFinished(() => {
    badge.dispose()
  })
  return {
    badge,
    name: () => host.querySelector('.tk-label text')?.textContent,
    opacity: () => host.querySelector<SVGSVGElement>('.tk-corner')!.style.opacity,
    player,
    sound
  }
}

describe('the speaker beside the recorded figure', () => {
  test('follows the recording through a handoff, a backward seek, a pause and a stepped beat', () => {
    const { badge, name, player, sound } = speaking()
    badge.place(0, 28, true, player)
    badge.place(1, 30.9, true, player)
    expect(name()).toBe('Emma')
    badge.place(1, 36, true, player)
    expect(name()).toBe('Kaylee')
    badge.reset()
    badge.place(1, 30.9, true, player)
    expect(name()).toBe('Emma')
    badge.place(1, 30.9, false, player)
    expect(name()).toBe('Emma')
    badge.place(4, 160, false, player)
    expect(name()).toBe('James')
    expect(player.captureStream).toHaveBeenCalledTimes(1)
    expect(sound.stream.tracks[0]!.stop).toHaveBeenCalledTimes(1)
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled()
  })

  test('fades at the closing cue and shows the portrait at rest when motion is off', async () => {
    const { badge, name, opacity, player } = speaking()
    badge.place(12, 598, true, player)
    expect(opacity()).toBe('0')
    await holding()
    badge.place(1, 30.9, true, player)
    expect([name(), opacity()]).toStrictEqual(['Kaylee', '1'])
    expect(player.captureStream).toHaveBeenCalledTimes(1)
  })
})

describe('the portrait when the page changes', () => {
  test('reads the palette again when the page changes its scheme', async () => {
    const colors = vi.spyOn(Corner.prototype, 'restyle')
    speaking()
    await nextTick()
    colors.mockClear()
    const root = document.documentElement
    root.classList.toggle('dark')
    await Promise.resolve()
    root.classList.toggle('dark')
    expect(colors).toHaveBeenCalledOnce()
  })

  test('restores a paused portrait on a step and on a change to reduced motion', async () => {
    const { badge, opacity, player } = speaking()
    badge.place(12, 598, false, player)
    expect(opacity()).toBe('0')
    badge.place(12, 598, false, player, true)
    expect(opacity()).toBe('1')
    badge.place(12, 598, false, player)
    expect(opacity()).toBe('0')
    await holding()
    badge.place(12, 598, false, player)
    expect(opacity()).toBe('1')
  })
})

describe('the recording’s voice', () => {
  test('waits for a late track and drops that listener when the page closes first', () => {
    const { player, sound } = speaking()
    const stream = Object.assign(new EventTarget(), sound.stream)
    stream.getTracks = () => []
    player.captureStream.mockReturnValue(stream as unknown as MediaStream)
    const first = recordedVoice(player)!
    expect(sound.nodes(sound.contexts[0]!, 'MediaStreamAudioSourceNode')).toHaveLength(0)
    first.close()
    const second = recordedVoice(player)!
    stream.getTracks = () => sound.stream.tracks
    stream.dispatchEvent(new Event('addtrack'))
    expect(sound.nodes(sound.contexts[0]!, 'MediaStreamAudioSourceNode')).toHaveLength(0)
    expect(sound.nodes(sound.contexts[1]!, 'MediaStreamAudioSourceNode')).toHaveLength(1)
    second.close()
    expect(sound.stream.tracks[0]!.stop).toHaveBeenCalledTimes(1)
  })

  test('reads only the copied track, and shows the portrait without it when capture fails', () => {
    const { player, sound } = speaking()
    sound.stream.level = 0.4
    const copy = recordedVoice(player)!
    copy.voice.read()
    expect(copy.voice.level).toBeGreaterThan(0)
    copy.close()
    player.captureStream.mockImplementation(() => {
      throw new Error('Unavailable')
    })
    expect(recordedVoice(player)).toBeUndefined()
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled()
  })
})

/**
 * A player that cannot be copied, over a recording silent for one second and
 * then loud, with the fetch and decoder the page would use.
 */
function uncopied(source = '/talk.webm') {
  const samples = Float32Array.from({ length: 16_000 }, (_, k) => (k < 8000 ? 0 : k % 2 ? 0.3 : -0.3))
  const fetched = vi.fn<typeof fetch>(() => Promise.resolve(new Response(new ArrayBuffer(8))))
  vi.stubGlobal('fetch', fetched)
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      decodeAudioData = () => Promise.resolve({ getChannelData: () => samples })
    }
  )
  const audio = Object.defineProperties(document.createElement('audio'), {
    captureStream: { value: undefined },
    currentSrc: { value: source },
    currentTime: { value: 0.5, writable: true }
  })
  return { audio, fetched }
}

describe('the voice of a player that cannot be copied', () => {
  test('reads a decoded copy at the playhead, decoding it once and leaving the player’s output alone', async () => {
    const { sound } = speaking()
    const { audio, fetched } = uncopied()
    const first = recordedVoice(audio)!
    first.close()
    const second = recordedVoice(audio)!
    audio.currentTime = 1.5
    await vi.waitFor(() => {
      second.voice.read()
      expect(second.voice.level).toBeGreaterThan(0)
    })
    second.close()
    expect(fetched).toHaveBeenCalledExactlyOnceWith('/talk.webm')
    expect(sound.contexts).toHaveLength(0)
  })

  test('rests where the file cannot be fetched and tries again on the next play', async () => {
    const { audio, fetched } = uncopied('/offline.webm')
    fetched.mockRejectedValue(new TypeError('offline'))
    const first = recordedVoice(audio)!
    first.voice.read()
    expect(first.voice.level).toBe(0)
    await vi.waitFor(() => {
      recordedVoice(audio)
      expect(fetched).toHaveBeenCalledTimes(2)
    })
  })

  test('shares one fetch and decode with the loudness the tracks are drawn from', async () => {
    const { audio, fetched } = uncopied('/shared.webm')
    const tracks = loudness(1, new URL('/shared.webm', location.href).href)
    recordedVoice(audio)!.close()
    expect(await tracks).toHaveLength(2)
    expect(fetched).toHaveBeenCalledTimes(1)
  })

  test('has no voice before the player has chosen its source', () => {
    expect(recordedVoice(uncopied('').audio)).toBeUndefined()
  })
})
