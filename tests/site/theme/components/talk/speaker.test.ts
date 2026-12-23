// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'

import { measured } from '../../../../../docs/.vitepress/theme/components/talk/measure.ts'
import { ringsOf } from '../../../../../docs/.vitepress/theme/components/talk/recorded-rings.ts'
import { loudness } from '../../../../../docs/.vitepress/theme/components/talk/recorded-voice.ts'
import { speaker } from '../../../../../docs/.vitepress/theme/components/talk/speaker.ts'
import { Corner } from '../../../../../docs/classroom/presentations/corner/corner.ts'
import { holding } from '../../../common/harness/mounting.ts'
import { BLUE, framed, staging, test } from '../../../common/presentations/stage.ts'

const RATE = 48_000

/**
 * A player of a recording at `source`, silent for its first second and then
 * speaking a syllable every 0.3 s to `seconds`, with the fetch and decoder the
 * page would use.
 */
function recorded(source: string, seconds = 2) {
  const samples = Float32Array.from({ length: seconds * RATE }, (_, k) => {
    const spoken = k >= RATE && (k / RATE) % 0.3 < 0.15
    return spoken ? (k % 2 ? 0.3 : -0.3) : 0
  })
  const fetched = vi.fn<typeof fetch>(() => Promise.resolve(new Response(new ArrayBuffer(8))))
  const contexts = vi.fn<() => void>()
  const terminate = vi.fn<() => void>()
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
      terminate,
      postMessage: (share: Float32Array) => {
        queueMicrotask(() => worker.dispatchEvent(new MessageEvent('message', { data: measured(share) })))
      }
    })
  })
  const audio = Object.defineProperties(document.createElement('audio'), {
    currentSrc: { value: source },
    currentTime: { value: 0, writable: true }
  })
  return { audio, contexts, fetched, samples, terminate }
}

/**
 * The badge on the page over a player of the recording.
 */
function speaking() {
  staging()
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ stroke: BLUE } as CSSStyleDeclaration)
  const host = framed()
  const badge = speaker(host)
  const played = recorded('/talk.webm', 8)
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

  test('draws a paused page’s rings once its slide’s take is read, fetching nothing', async () => {
    const { audio, badge, canvas, fetched } = speaking()
    const fill = vi.spyOn(canvas(), 'fill')
    badge.place(0, 10, false, audio)
    expect(fill).not.toHaveBeenCalled()
    await ringsOf(0)
    expect(fill).toHaveBeenCalled()
    expect(fetched).not.toHaveBeenCalled()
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
  test.for([
    { drawn: false, seconds: 34.1 },
    { drawn: true, seconds: 40 }
  ])('print from the next voice at $seconds s: $drawn', async ({ drawn, seconds }) => {
    const { audio, badge, canvas } = speaking()
    const fill = vi.spyOn(canvas(), 'fill')
    badge.place(1, seconds, false, audio)
    await Promise.all([ringsOf(0), ringsOf(1)])
    expect(fill.mock.calls.length > 0).toBe(drawn)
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

describe('the recording’s loudness', () => {
  test('is each step’s root mean square, the recording decoded once for every reader', async () => {
    const { contexts, fetched, samples } = recorded('/long.webm', 12)
    const tracks = [loudness(60, '/long.webm'), loudness(60, '/long.webm')]
    expect(await Promise.all(tracks)).toStrictEqual([
      measured(samples).map(Math.sqrt),
      measured(samples).map(Math.sqrt)
    ])
    expect(fetched).toHaveBeenCalledExactlyOnceWith(new URL('/long.webm', location.href).href)
    expect(contexts).not.toHaveBeenCalled()
  })

  test('tries again after a file that cannot be fetched', async () => {
    const { fetched } = recorded('/offline.webm')
    fetched.mockRejectedValueOnce(new TypeError('offline'))
    await expect(loudness(1, '/offline.webm')).rejects.toThrow('offline')
    await loudness(1, '/offline.webm')
    expect(fetched).toHaveBeenCalledTimes(2)
  })

  test('ends its measuring worker once the recording is measured', async () => {
    const { terminate } = recorded('/measured.webm')
    await loudness(1, '/measured.webm')
    expect(terminate).toHaveBeenCalledOnce()
  })

  test('is absent in a browser with no decoder', async () => {
    recorded('/talk.webm')
    Reflect.deleteProperty(globalThis, 'OfflineAudioContext')
    expect(await loudness(1, '/talk.webm')).toBeUndefined()
  })
})
