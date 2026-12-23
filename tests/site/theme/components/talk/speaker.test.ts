// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'

import { type Share, measured } from '../../../../../docs/.vitepress/theme/components/talk/measure.ts'
import { loudness, recordedVoice } from '../../../../../docs/.vitepress/theme/components/talk/recorded-voice.ts'
import { speaker } from '../../../../../docs/.vitepress/theme/components/talk/speaker.ts'
import { Corner } from '../../../../../docs/classroom/presentations/corner/corner.ts'
import { holding } from '../../../common/harness/mounting.ts'
import { BLUE, framed, staging, test } from '../../../common/presentations/stage.ts'

const RATE = 48_000

/**
 * A player of a recording at `source`, silent for its first `quiet` seconds and
 * then speaking a syllable every 0.3 s to `seconds`, with the fetch and decoder
 * the page would use.
 */
function recorded(source: string, seconds = 2, quiet = 1) {
  const samples = Float32Array.from({ length: seconds * RATE }, (_, k) => {
    const spoken = k >= quiet * RATE && (k / RATE) % 0.3 < 0.15
    return spoken ? (k % 2 ? 0.3 : -0.3) : 0
  })
  const fetched = vi.fn<typeof fetch>(() => Promise.resolve(new Response(new ArrayBuffer(8))))
  const contexts = vi.fn<() => void>()
  vi.stubGlobal('fetch', fetched)
  vi.stubGlobal('AudioContext', contexts)
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      decodeAudioData = () => Promise.resolve({ getChannelData: () => samples })
    }
  )
  vi.stubGlobal('Worker', function Measurer() {
    const worker = new EventTarget()
    return Object.assign(worker, {
      terminate: vi.fn<() => void>(),
      postMessage: (share: Share) => {
        queueMicrotask(() => worker.dispatchEvent(new MessageEvent('message', { data: measured(share) })))
      }
    })
  })
  const audio = Object.defineProperties(document.createElement('audio'), {
    currentSrc: { value: source },
    currentTime: { value: 0, writable: true }
  })
  return { audio, contexts, fetched, samples }
}

/**
 * The badge on the page over a player of the recording.
 */
function speaking(source = '/talk.webm') {
  staging()
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ stroke: BLUE } as CSSStyleDeclaration)
  const host = framed()
  const badge = speaker(host)
  const played = recorded(source, 8)
  onTestFinished(() => {
    badge.dispose()
  })
  return {
    ...played,
    badge,
    canvas: () => host.querySelector('canvas')!.getContext('2d')!,
    name: () => host.querySelector('.tk-label text')?.textContent,
    opacity: () => host.querySelector<SVGSVGElement>('.tk-corner')!.style.opacity
  }
}

describe('the speaker beside the recorded figure', () => {
  test('follows the recording through a handoff, a backward seek, a pause and a stepped beat', () => {
    const { audio, badge, contexts, name } = speaking()
    badge.place(0, 28, true, audio)
    badge.place(1, 30.9, true, audio)
    expect(name()).toBe('Emma')
    badge.place(1, 36, true, audio)
    expect(name()).toBe('Kaylee')
    badge.reset()
    badge.place(1, 30.9, true, audio)
    expect(name()).toBe('Emma')
    badge.place(1, 30.9, false, audio)
    expect(name()).toBe('Emma')
    badge.place(4, 160, false, audio)
    expect(name()).toBe('James')
    expect(contexts).not.toHaveBeenCalled()
  })

  test('draws the rings of the second a paused page opens on, once the recording is measured', async () => {
    const { audio, badge, canvas } = speaking('/paused.webm')
    const fill = vi.spyOn(canvas(), 'fill')
    badge.place(0, 6, false, audio)
    expect(fill).not.toHaveBeenCalled()
    await vi.waitFor(() => {
      expect(fill).toHaveBeenCalled()
    })
  })

  test('fades at the closing cue and shows the portrait at rest when motion is off', async () => {
    const { audio, badge, name, opacity } = speaking()
    badge.place(12, 598, true, audio)
    expect(opacity()).toBe('0')
    await holding()
    badge.place(1, 30.9, true, audio)
    expect([name(), opacity()]).toStrictEqual(['Kaylee', '1'])
  })
})

describe('the rings at a handover', () => {
  test('print nothing from the next voice until the portrait before it has left', async () => {
    const { badge, canvas } = speaking('/handover.webm')
    const { audio } = recorded('/handover.webm', 40)
    const fill = vi.spyOn(canvas(), 'fill')
    badge.place(1, 35.4, false, audio)
    await vi.waitFor(() => {
      expect(fill).toHaveBeenCalled()
    })
    badge.reset()
    fill.mockClear()
    badge.place(1, 34.1, false, audio)
    expect(fill).not.toHaveBeenCalled()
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
    const { audio, badge, opacity } = speaking()
    badge.place(12, 598, false, audio)
    expect(opacity()).toBe('0')
    badge.place(12, 598, false, audio, true)
    expect(opacity()).toBe('1')
    badge.place(12, 598, false, audio)
    expect(opacity()).toBe('0')
    await holding()
    badge.place(12, 598, false, audio)
    expect(opacity()).toBe('1')
  })
})

describe('the recording’s voice', () => {
  test.for([
    { at: 0.5, heard: false, spoken: [[0, 2]], title: 'silence' },
    { at: 1.3, heard: true, spoken: [[0, 2]], title: 'a syllable' },
    { at: 1.3, heard: false, spoken: [[1.4, 2]], title: 'a sound outside the voice’s span' }
  ])('reads $title at any moment of the decoded copy', async ({ at, heard, spoken }) => {
    const voice = recordedVoice(recorded('/talk.webm').audio, spoken)!
    await voice.loaded
    voice.read(at)
    expect(voice.level > 0).toBe(heard)
  })

  test('reads at the playhead where no moment is named', async () => {
    const { audio } = recorded('/talk.webm')
    const voice = recordedVoice(audio, [[0, 2]])!
    await voice.loaded
    audio.currentTime = 1.3
    voice.read()
    expect(voice.level).toBeGreaterThan(0)
  })

  test('decodes once for the voice and the tracks, leaving the player’s output alone', async () => {
    const { audio, contexts, fetched } = recorded('/shared.webm')
    const tracks = loudness(20, new URL('/shared.webm', location.href).href)
    await recordedVoice(audio, [])!.loaded
    const levels = await tracks
    expect([levels!.length, levels![0], levels![24]! > 0]).toStrictEqual([40, 0, true])
    expect(fetched).toHaveBeenCalledExactlyOnceWith(new URL('/shared.webm', location.href).href)
    expect(contexts).not.toHaveBeenCalled()
  })

  test('rests where the file cannot be fetched and tries again on the next play', async () => {
    const { audio, fetched } = recorded('/offline.webm')
    fetched.mockRejectedValue(new TypeError('offline'))
    const first = recordedVoice(audio, [[0, 2]])!
    await first.loaded
    first.read(1.3)
    expect([first.ready, first.level]).toStrictEqual([false, 0])
    await recordedVoice(audio, [])!.loaded
    expect(fetched).toHaveBeenCalledTimes(2)
  })
})

describe('a take’s stated loudness', () => {
  /** The level a syllable reads at in the file, a square wave of amplitude 0.3. */
  const FILE = (10 * Math.log10(0.3 ** 2) + 50) / 40

  test.for([
    { decibels: 0, takes: [], title: 'as the file where none is stated' },
    { decibels: -20, takes: [{ lands: -1, loudness: -20 }], title: 'under the file past the climb' },
    { decibels: -9, takes: [{ lands: 1.5, loudness: 0 }], title: '9 dB down before the speaker lands' },
    { decibels: -4.5, takes: [{ lands: 0.3, loudness: 0 }], title: '4.5 dB down halfway up the climb' },
    { decibels: 20, takes: [{ lands: -1, loudness: 20 }], title: 'no louder than full' }
  ])('reads a syllable $title', async ({ decibels, takes }) => {
    const voice = recordedVoice(recorded('/talk.webm').audio, [[0, 2]], takes)!
    await voice.loaded
    voice.read(1.3)
    expect(voice.level).toBeCloseTo(0.6 * Math.min(1, FILE + decibels / 40), 4)
  })
})

describe('the recording’s brightness', () => {
  test('is the difference power against the signal power, read as a frequency', () => {
    const tones = [500, 3000]
    const samples = Float32Array.from({ length: RATE / 10 }, (_, k) =>
      tones.reduce((sum, hertz) => sum + 0.2 * Math.sin((2 * Math.PI * hertz * k) / RATE), 0)
    )
    const ratio = Math.hypot(...tones.map(hertz => 2 * Math.sin((Math.PI * hertz) / RATE))) / Math.SQRT2
    expect(measured({ lead: 0, samples: samples }).bright[5]).toBeCloseTo((ratio * RATE) / (2 * Math.PI * 4000), 2)
  })

  test('holds its last reading while the voice is too quiet to judge', async () => {
    const voice = recordedVoice(recorded('/quiet.webm').audio, [[1.4, 2]])!
    await voice.loaded
    voice.read(1.3)
    const held = voice.bright
    voice.read(1.6)
    expect([held, voice.bright]).toStrictEqual([0.5, 1])
  })
})

describe('a recording measured a share at a time', () => {
  test('reads past the first share as it would read the recording measured whole', async () => {
    const { audio, samples } = recorded('/long.webm', 12)
    const whole = measured({ lead: 0, samples: samples })
    const voice = recordedVoice(audio, [[0, 12]])!
    await voice.loaded
    const steps = [0, 599, 600, 601, 719]
    const brightness = steps.map(step => {
      voice.read(step / 60)
      return voice.bright
    })
    expect(brightness).toStrictEqual(steps.map(step => whole.bright[step]))
    expect(await loudness(60, '/long.webm')).toStrictEqual(whole.power.map(Math.sqrt))
  })
})

describe('a player or browser with nothing to read', () => {
  test('has no voice before the player has chosen its source', () => {
    expect(recordedVoice(recorded('').audio, [])).toBeUndefined()
  })

  test('has neither voice nor loudness in a browser with no decoder', async () => {
    const { audio } = recorded('/talk.webm')
    Reflect.deleteProperty(globalThis, 'OfflineAudioContext')
    expect([recordedVoice(audio, []), await loudness(1, '/talk.webm')]).toStrictEqual([undefined, undefined])
  })
})
