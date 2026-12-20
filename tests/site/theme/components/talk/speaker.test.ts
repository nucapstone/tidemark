// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'
import { nextTick }                            from 'vue'

import { recordedVoice }               from '../../../../../docs/.vitepress/theme/components/talk/recorded-voice.ts'
import { speaker }                     from '../../../../../docs/.vitepress/theme/components/talk/speaker.ts'
import { Corner }                      from '../../../../../docs/classroom/presentations/corner/corner.ts'
import { holding }                     from '../../../common/harness/mounting.ts'
import { hearing }                     from '../../../common/presentations/audio.ts'
import { BLUE, framed, staging, test } from '../../../common/presentations/stage.ts'

/**
 * The badge on the page with a copy of the recording's sound.
 */
function speaking() {
  staging()
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ stroke: BLUE } as CSSStyleDeclaration)
  const host   = framed()
  const badge  = speaker(host)
  const sound  = hearing()
  const stream = vi.fn<() => MediaStream>(() => sound.stream as unknown as MediaStream)
  const player = Object.assign(document.createElement('audio'), { captureStream: stream })
  onTestFinished(() => { badge.dispose() })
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
    badge.place(4, 30.9, false, player)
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

  test('closes the WebKit route on disposal even after a pause detached the analyser', () => {
    const { badge, sound } = speaking()
    const audio = document.createElement('audio')
    Object.defineProperty(audio, 'captureStream', { value: undefined })
    // The analyser mock only generates samples for copied streams. Exercise
    // the media-element route during the introduction before the first word.
    badge.place(0, 0, true, audio)
    const close = vi.spyOn(sound.contexts.at(-1)!, 'close')
    badge.place(0, 1, false, audio)
    expect(close).not.toHaveBeenCalled()
    badge.place(0, 1, true, audio)
    badge.place(0, 2, false, audio)
    badge.dispose()
    expect(sound.contexts).toHaveLength(1)
    expect(close).toHaveBeenCalledOnce()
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

  test('reads only the copied track, or shows the portrait without it when capture is unavailable', () => {
    const { player, sound } = speaking()
    sound.stream.level = 0.4
    const copy = recordedVoice(player)!
    copy.voice.read()
    expect(copy.voice.level).toBeGreaterThan(0)
    copy.close()
    const unsupported = document.createElement('audio')
    Object.defineProperty(unsupported, 'captureStream', { value: undefined })
    const first  = recordedVoice(unsupported)!
    const routed = sound.contexts.at(-1)!
    const resume = vi.spyOn(routed, 'resume')
    Object.defineProperty(routed, 'state', { configurable: true, value: 'suspended' })
    first.close()
    const second = recordedVoice(unsupported)!
    second.close()
    expect(resume).toHaveBeenCalledOnce()
    expect(second.voice).toBe(first.voice)
    expect(sound.nodes(routed, 'MediaElementAudioSourceNode')).toHaveLength(1)
    expect(recordedVoice(Object.assign(player, { captureStream: () => { throw new Error('Unavailable') } }))).toBeUndefined()
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled()
  })
})
