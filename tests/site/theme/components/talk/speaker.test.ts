// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'

import { ringsOf } from '../../../../../docs/.vitepress/theme/components/talk/recorded-rings.ts'
import { speaker } from '../../../../../docs/.vitepress/theme/components/talk/speaker.ts'
import { Corner } from '../../../../../docs/classroom/presentations/corner/corner.ts'
import { holding } from '../../../common/harness/mounting.ts'
import { BLUE, framed, staging, test } from '../../../common/presentations/stage.ts'

/**
 * A player of a recording, with stand-ins for the fetch and the audio context
 * the speaker leaves alone.
 */
function recorded() {
  const fetched = vi.fn<typeof fetch>(() => Promise.resolve(new Response(new ArrayBuffer(8))))
  const contexts = vi.fn<() => void>()
  vi.stubGlobal('fetch', fetched)
  vi.stubGlobal('AudioContext', contexts)
  const audio = Object.defineProperties(document.createElement('audio'), {
    currentSrc: { value: '/talk.webm' },
    currentTime: { value: 0, writable: true }
  })
  return { audio, contexts, fetched }
}

/**
 * The badge on the page over a player of the recording.
 */
function speaking() {
  staging()
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ stroke: BLUE } as CSSStyleDeclaration)
  const host = framed()
  const badge = speaker(host)
  const played = recorded()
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
